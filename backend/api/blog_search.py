"""Full-text search, relevance ranking, and snippet extraction for BlogPost.

Works identically on SQLite (local dev) and PostgreSQL (production) with zero
external dependencies, supporting mixed Chinese/English queries, quoted exact
phrases, multi-term AND matching with graceful OR fallback, and N+1-free queries.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Iterable, List, Sequence, Tuple

from django.db.models import Q, QuerySet

MAX_QUERY_LENGTH = 120
MAX_TERMS = 8

_TOKEN_RE = re.compile(r'"([^"]+)"|\'([^\']+)\'|(\S+)')
_MD_STRIP_RE = re.compile(
    r"```[\s\S]*?```|`([^`]+)`|!\[[^\]]*\]\([^)]*\)|\[([^\]]+)\]\([^)]*\)"
    r"|^\s*#{1,6}\s+|^\s*>\s?|[*_~]",
    re.MULTILINE,
)


def parse_search_terms(raw_query: str) -> Tuple[str, List[str]]:
    """Return normalized full query string and deduplicated search terms."""
    cleaned = (raw_query or "").strip()[:MAX_QUERY_LENGTH]
    if not cleaned:
        return "", []

    terms: List[str] = []
    seen = set()
    for match in _TOKEN_RE.finditer(cleaned):
        token = (match.group(1) or match.group(2) or match.group(3) or "").strip()
        if not token:
            continue
        key = token.lower()
        if key not in seen:
            seen.add(key)
            terms.append(token)
        if len(terms) >= MAX_TERMS:
            break
    return cleaned, terms


def build_term_q(term: str) -> Q:
    """Match a single term across title, summary, content, category, and tags."""
    return (
        Q(title__icontains=term)
        | Q(summary__icontains=term)
        | Q(content__icontains=term)
        | Q(category__name__icontains=term)
        | Q(tags__name__icontains=term)
    )


def filter_posts_queryset(queryset: QuerySet, raw_query: str) -> QuerySet:
    """Apply multi-term AND search filter with graceful OR fallback for 2+ terms."""
    _, terms = parse_search_terms(raw_query)
    if not terms:
        return queryset

    and_qs = queryset
    for term in terms:
        and_qs = and_qs.filter(build_term_q(term))
    and_qs = and_qs.distinct()
    if len(terms) == 1 or and_qs.exists():
        return and_qs

    or_q = Q()
    for term in terms:
        or_q |= build_term_q(term)
    return queryset.filter(or_q).distinct()


def strip_markdown_plain(text: str) -> str:
    """Convert Markdown text into compact plain text suitable for search snippets."""
    if not text:
        return ""

    def _repl(m: re.Match) -> str:
        if m.group(1) is not None:
            return m.group(1)
        if m.group(2) is not None:
            return m.group(2)
        return " "

    plain = _MD_STRIP_RE.sub(_repl, text)
    return re.sub(r"\s+", " ", plain).strip()


def extract_snippet(content: str, summary: str, terms: Sequence[str], radius: int = 56) -> str:
    """Extract a readable context window centered around the best term hit."""
    plain_content = strip_markdown_plain(content)
    plain_summary = strip_markdown_plain(summary)
    lower_content = plain_content.lower()

    hit_pos = -1
    for term in terms:
        pos = lower_content.find(term.lower())
        if pos != -1 and (hit_pos == -1 or pos < hit_pos):
            hit_pos = pos

    if hit_pos != -1:
        start = max(0, hit_pos - radius)
        end = min(len(plain_content), hit_pos + radius + 36)
        snippet = plain_content[start:end].strip()
        if start > 0:
            snippet = "…" + snippet
        if end < len(plain_content):
            snippet = snippet + "…"
        return snippet

    fallback = plain_summary or plain_content
    if len(fallback) > 120:
        return fallback[:120].rstrip() + "…"
    return fallback


@dataclass
class RankedPost:
    post: object
    score: float
    matched_in: List[str]
    snippet: str


def rank_posts(posts: Iterable[object], raw_query: str) -> Tuple[List[str], List[RankedPost]]:
    """Score and sort candidate posts by field-weighted relevance + recency."""
    full_query, terms = parse_search_terms(raw_query)
    if not terms:
        return [], []

    full_lower = full_query.lower()
    ranked: List[RankedPost] = []

    for post in posts:
        title = post.title or ""
        summary = post.summary or ""
        content = post.content or ""
        category_name = post.category.name if getattr(post, "category", None) else ""
        tag_names = [t.name for t in post.tags.all()]

        title_l = title.lower()
        summary_l = summary.lower()
        content_l = content.lower()
        cat_l = category_name.lower()
        tags_l = [t.lower() for t in tag_names]

        score = 0.0
        matched_in: List[str] = []

        if full_lower in title_l:
            score += 100.0
            if title_l.startswith(full_lower):
                score += 20.0

        title_hit = False
        summary_hit = False
        content_hit = False
        cat_hit = False
        tag_hit = False
        matched_terms = 0

        for term in terms:
            tl = term.lower()
            term_found = False

            if tl in title_l:
                score += 35.0
                if title_l.startswith(tl):
                    score += 12.0
                title_hit = True
                term_found = True

            if cat_l and tl in cat_l:
                score += 20.0
                cat_hit = True
                term_found = True

            if any(tl in tn for tn in tags_l):
                score += 22.0
                tag_hit = True
                term_found = True

            if tl in summary_l:
                score += 14.0
                summary_hit = True
                term_found = True

            occ = content_l.count(tl)
            if occ > 0:
                score += 6.0 + min(10.0, occ * 2.0)
                content_hit = True
                term_found = True

            if term_found:
                matched_terms += 1

        if matched_terms == 0:
            continue

        # Bonus when all terms match
        if matched_terms == len(terms) and len(terms) > 1:
            score += 25.0

        if title_hit:
            matched_in.append("title")
        if cat_hit:
            matched_in.append("category")
        if tag_hit:
            matched_in.append("tag")
        if summary_hit:
            matched_in.append("summary")
        if content_hit:
            matched_in.append("content")

        snippet = extract_snippet(content, summary, terms)
        ranked.append(RankedPost(post=post, score=score, matched_in=matched_in, snippet=snippet))

    ranked.sort(
        key=lambda item: (
            item.score,
            (item.post.published_at or item.post.created_at).timestamp()
            if (item.post.published_at or item.post.created_at)
            else 0.0,
        ),
        reverse=True,
    )
    return terms, ranked
