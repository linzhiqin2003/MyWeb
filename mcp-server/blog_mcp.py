#!/usr/bin/env python3
"""
MCP Server for MyWeb Blog (www.lzqqq.org).

Provides local AI agents (Antigravity, Claude Code, Codex) with full CRUD tools
for blog posts, categories, tags, and image uploads via the MyWeb REST API.

Configuration (environment variables override ~/.config/myweb-blog-mcp/env):
    MYWEB_BLOG_URL        Base URL (default: https://www.lzqqq.org)
    MYWEB_CHEF_USERNAME   Chef username for /api/chef/login/
    MYWEB_CHEF_PASSWORD   Chef password for /api/chef/login/
    MYWEB_CHEF_TOKEN      Optional pre-signed X-Chef-Token
    MYWEB_BLOG_ENV_FILE   Optional custom env file path
"""

from __future__ import annotations

import json
import logging
import mimetypes
import os
import sys
from enum import Enum
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import quote

import httpx
from mcp.server.fastmcp import FastMCP
from pydantic import BaseModel, ConfigDict, Field, model_validator

# Keep stdio clean for MCP JSON-RPC frames
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpcore").setLevel(logging.WARNING)

DEFAULT_BASE_URL = "https://www.lzqqq.org"
DEFAULT_ENV_FILE = Path.home() / ".config" / "myweb-blog-mcp" / "env"
ALLOWED_IMAGE_TYPES = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".gif": "image/gif",
    ".webp": "image/webp",
}
MAX_IMAGE_BYTES = 5 * 1024 * 1024

mcp = FastMCP("myweb_blog_mcp")


def _load_env_file(path: Path) -> Dict[str, str]:
    """Read simple KEY=VALUE lines from an env file without mutating os.environ."""
    values: Dict[str, str] = {}
    if not path.is_file():
        return values
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip()
        if len(val) >= 2 and val[0] == val[-1] and val[0] in ("'", '"'):
            val = val[1:-1]
        if key:
            values[key] = val
    return values


def load_config() -> Dict[str, str]:
    """Resolve runtime config with os.environ taking precedence over env file."""
    env_file = Path(os.environ.get("MYWEB_BLOG_ENV_FILE", str(DEFAULT_ENV_FILE))).expanduser()
    file_vals = _load_env_file(env_file)

    def _get(name: str, default: str = "") -> str:
        return (os.environ.get(name) or file_vals.get(name) or default).strip()

    base_url = _get("MYWEB_BLOG_URL", DEFAULT_BASE_URL).rstrip("/")
    return {
        "base_url": base_url,
        "username": _get("MYWEB_CHEF_USERNAME"),
        "password": _get("MYWEB_CHEF_PASSWORD"),
        "token": _get("MYWEB_CHEF_TOKEN"),
        "env_file": str(env_file),
    }


class BlogApiError(RuntimeError):
    """Structured error carrying actionable guidance for the calling agent."""


class BlogApiClient:
    """Async HTTP client wrapping MyWeb's /api/blog/* endpoints with X-Chef-Token auth."""

    def __init__(self, config: Optional[Dict[str, str]] = None, transport: Any = None) -> None:
        self._config = config or load_config()
        self._token: str = self._config.get("token", "")
        self._transport = transport

    @property
    def base_url(self) -> str:
        return self._config["base_url"]

    def post_url(self, slug: str) -> str:
        return f"{self.base_url}/blog/{quote(slug, safe='')}"

    def _make_client(self) -> httpx.AsyncClient:
        kwargs: Dict[str, Any] = {"timeout": 30.0, "follow_redirects": True}
        if self._transport is not None:
            kwargs["transport"] = self._transport
        return httpx.AsyncClient(**kwargs)

    async def _login(self, client: httpx.AsyncClient) -> str:
        username = self._config.get("username", "")
        password = self._config.get("password", "")
        if not username or not password:
            raise BlogApiError(
                "Missing blog credentials. Set MYWEB_CHEF_USERNAME and MYWEB_CHEF_PASSWORD "
                f"in environment or in {self._config.get('env_file', DEFAULT_ENV_FILE)}."
            )
        resp = await client.post(
            f"{self.base_url}/api/chef/login/",
            json={"username": username, "password": password},
        )
        if resp.status_code == 401:
            raise BlogApiError(
                "Chef login rejected (401). Verify MYWEB_CHEF_USERNAME and MYWEB_CHEF_PASSWORD."
            )
        resp.raise_for_status()
        data = resp.json()
        token = data.get("token", "")
        if not token:
            raise BlogApiError("Chef login succeeded without returning a token.")
        self._token = token
        return token

    async def request(
        self,
        method: str,
        path: str,
        *,
        require_auth: bool = True,
        params: Optional[Dict[str, Any]] = None,
        json_body: Optional[Dict[str, Any]] = None,
        files: Optional[Dict[str, Any]] = None,
    ) -> Any:
        url = f"{self.base_url}{path}"
        async with self._make_client() as client:
            for attempt in range(2):
                headers: Dict[str, str] = {}
                if require_auth:
                    if not self._token:
                        await self._login(client)
                    headers["X-Chef-Token"] = self._token

                resp = await client.request(
                    method,
                    url,
                    params=params,
                    json=json_body,
                    files=files,
                    headers=headers,
                )

                # Retry once on expired/invalid chef token
                if require_auth and resp.status_code in (401, 403) and attempt == 0:
                    self._token = ""
                    await self._login(client)
                    continue

                if resp.status_code == 204:
                    return None

                if resp.status_code >= 400:
                    detail = _extract_error_detail(resp)
                    raise BlogApiError(f"HTTP {resp.status_code} on {method} {path}: {detail}")

                return resp.json()

        raise BlogApiError(f"Authentication retry exhausted for {method} {path}.")

    async def resolve_or_create_category_id(self, name: str) -> int:
        categories = await self.request("GET", "/api/blog/categories/", require_auth=False)
        target = name.strip().lower()
        for cat in categories:
            if (cat.get("name") or "").strip().lower() == target:
                return int(cat["id"])
        created = await self.request(
            "POST",
            "/api/blog/categories/",
            require_auth=True,
            json_body={"name": name.strip()},
        )
        return int(created["id"])

    async def resolve_or_create_tag_ids(self, names: List[str]) -> List[int]:
        existing = await self.request("GET", "/api/blog/tags/", require_auth=False)
        by_lower = {(t.get("name") or "").strip().lower(): int(t["id"]) for t in existing}
        tag_ids: List[int] = []
        seen: set[int] = set()
        for raw in names:
            clean = raw.strip()
            if not clean:
                continue
            key = clean.lower()
            if key in by_lower:
                tid = by_lower[key]
            else:
                created = await self.request(
                    "POST",
                    "/api/blog/tags/",
                    require_auth=True,
                    json_body={"name": clean},
                )
                tid = int(created["id"])
                by_lower[key] = tid
            if tid not in seen:
                seen.add(tid)
                tag_ids.append(tid)
        return tag_ids

    async def upload_cover_image(self, post_id: int, file_path: str) -> Dict[str, Any]:
        path, mime = _validate_local_image(file_path)
        with path.open("rb") as fh:
            return await self.request(
                "PATCH",
                f"/api/blog/posts/{post_id}/",
                require_auth=True,
                files={"cover_image": (path.name, fh, mime)},
            )

    async def upload_inline_image(self, file_path: str) -> Dict[str, Any]:
        path, mime = _validate_local_image(file_path)
        with path.open("rb") as fh:
            return await self.request(
                "POST",
                "/api/blog/posts/upload-image/",
                require_auth=True,
                files={"image": (path.name, fh, mime)},
            )


def _validate_local_image(file_path: str) -> tuple[Path, str]:
    path = Path(file_path).expanduser().resolve()
    if not path.is_file():
        raise BlogApiError(f"Image file not found: {path}")
    size = path.stat().st_size
    if size == 0:
        raise BlogApiError(f"Image file is empty: {path}")
    if size > MAX_IMAGE_BYTES:
        raise BlogApiError(
            f"Image file exceeds 5MB limit ({size / (1024 * 1024):.2f} MB): {path.name}"
        )
    ext = path.suffix.lower()
    mime = ALLOWED_IMAGE_TYPES.get(ext) or mimetypes.guess_type(path.name)[0] or ""
    if mime not in set(ALLOWED_IMAGE_TYPES.values()):
        raise BlogApiError(
            f"Unsupported image format '{ext}'. Supported: {', '.join(sorted(ALLOWED_IMAGE_TYPES))}."
        )
    return path, mime


def _extract_error_detail(resp: httpx.Response) -> str:
    try:
        body = resp.json()
        if isinstance(body, dict):
            return json.dumps(body, ensure_ascii=False)
        return str(body)
    except Exception:
        text = resp.text.strip()
        return text[:300] if text else resp.reason_phrase


def _format_post_summary(post: Dict[str, Any], client: BlogApiClient) -> Dict[str, Any]:
    return {
        "id": post.get("id"),
        "title": post.get("title"),
        "slug": post.get("slug"),
        "url": client.post_url(post["slug"]) if post.get("slug") else "",
        "summary": post.get("summary") or "",
        "category": (
            {"id": post["category"]["id"], "name": post["category"]["name"], "slug": post["category"]["slug"]}
            if post.get("category")
            else None
        ),
        "tags": [{"id": t["id"], "name": t["name"]} for t in (post.get("tags") or [])],
        "is_published": bool(post.get("is_published")),
        "is_featured": bool(post.get("is_featured")),
        "reading_time": post.get("reading_time"),
        "view_count": post.get("view_count"),
        "cover_image": post.get("cover_image"),
        "published_at": post.get("published_at"),
        "created_at": post.get("created_at"),
    }


def _format_post_detail(post: Dict[str, Any], client: BlogApiClient) -> Dict[str, Any]:
    data = _format_post_summary(post, client)
    data["content"] = post.get("content") or ""
    data["updated_at"] = post.get("updated_at")
    return data


def _format_error(exc: Exception) -> str:
    if isinstance(exc, BlogApiError):
        return f"Error: {exc}"
    if isinstance(exc, httpx.TimeoutException):
        return "Error: Request to blog API timed out. Check network connectivity and retry."
    if isinstance(exc, httpx.ConnectError):
        return f"Error: Could not connect to blog API ({load_config()['base_url']}). Check MYWEB_BLOG_URL."
    if isinstance(exc, httpx.HTTPStatusError):
        return f"Error: Blog API returned HTTP {exc.response.status_code}: {_extract_error_detail(exc.response)}"
    return f"Error: {type(exc).__name__}: {exc}"


_shared_client: Optional[BlogApiClient] = None


def get_client() -> BlogApiClient:
    global _shared_client
    if _shared_client is None:
        _shared_client = BlogApiClient()
    return _shared_client


# ==================== Pydantic Input Models ====================


class PostStatusFilter(str, Enum):
    ALL = "all"
    PUBLISHED = "published"
    DRAFT = "draft"


class ListPostsInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    status: PostStatusFilter = Field(
        default=PostStatusFilter.ALL,
        description="Filter by publication status: 'all' (includes drafts), 'published', or 'draft'.",
    )
    category: Optional[str] = Field(
        default=None,
        description="Optional category slug to filter by (e.g. 'essays', 'tech-notes').",
    )
    tag: Optional[str] = Field(
        default=None,
        description="Optional exact tag name to filter by.",
    )
    featured_only: bool = Field(
        default=False,
        description="When true, return only featured posts.",
    )
    search: Optional[str] = Field(
        default=None,
        description="Optional keyword to search in title or Markdown content.",
    )
    limit: int = Field(default=30, ge=1, le=100, description="Max posts to return (1-100).")
    offset: int = Field(default=0, ge=0, description="Pagination offset.")


class GetPostInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    post_id: Optional[int] = Field(default=None, ge=1, description="Integer post ID.")
    slug: Optional[str] = Field(default=None, min_length=1, description="Post URL slug.")

    @model_validator(mode="after")
    def require_id_or_slug(self) -> "GetPostInput":
        if self.post_id is None and not self.slug:
            raise ValueError("Provide either 'post_id' or 'slug'.")
        return self


class CreatePostInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    title: str = Field(..., min_length=1, max_length=200, description="Post title.")
    content: str = Field(..., min_length=1, description="Markdown body content (do not repeat # title at top).")
    summary: str = Field(
        default="",
        max_length=500,
        description="Optional concise plain-text summary (no markdown headings).",
    )
    category_id: Optional[int] = Field(default=None, ge=1, description="Existing category ID.")
    category_name: Optional[str] = Field(
        default=None,
        min_length=1,
        max_length=100,
        description="Category name; resolved case-insensitively or created automatically if new.",
    )
    tag_ids: Optional[List[int]] = Field(default=None, description="List of existing tag IDs.")
    tag_names: Optional[List[str]] = Field(
        default=None,
        description="List of tag names; resolved or created automatically if new.",
    )
    related_post_ids: Optional[List[int]] = Field(
        default=None,
        description="Optional list of related post IDs for the knowledge graph.",
    )
    is_published: bool = Field(
        default=False,
        description="True to publish immediately, False to save as draft (default: False).",
    )
    is_featured: bool = Field(
        default=False,
        description="True to pin in the top gallery grid.",
    )
    cover_image_path: Optional[str] = Field(
        default=None,
        description="Optional local image file path (png/jpg/webp/gif, <=5MB) to upload as cover image.",
    )


class UpdatePostInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    post_id: int = Field(..., ge=1, description="ID of the post to update.")
    title: Optional[str] = Field(default=None, min_length=1, max_length=200, description="New title.")
    content: Optional[str] = Field(default=None, min_length=1, description="New full Markdown content.")
    summary: Optional[str] = Field(default=None, max_length=500, description="New plain-text summary.")
    category_id: Optional[int] = Field(default=None, ge=1, description="Assign existing category ID.")
    category_name: Optional[str] = Field(
        default=None,
        min_length=1,
        max_length=100,
        description="Assign category by name (auto-created if it does not exist).",
    )
    clear_category: bool = Field(default=False, description="Set true to remove category assignment.")
    tag_ids: Optional[List[int]] = Field(default=None, description="Replace tags with these tag IDs.")
    tag_names: Optional[List[str]] = Field(
        default=None,
        description="Replace tags with these tag names (auto-created if new).",
    )
    related_post_ids: Optional[List[int]] = Field(
        default=None,
        description="Replace related_posts for knowledge graph with these post IDs.",
    )
    is_published: Optional[bool] = Field(default=None, description="Publish (true) or unpublish to draft (false).")
    is_featured: Optional[bool] = Field(default=None, description="Feature (true) or unfeature (false).")
    cover_image_path: Optional[str] = Field(
        default=None,
        description="Local image file path to upload as a new cover image.",
    )
    clear_cover_image: bool = Field(default=False, description="Set true to remove the cover image.")


class DeletePostInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    post_id: int = Field(..., ge=1, description="ID of the post to delete permanently.")


class UploadImageInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    file_path: str = Field(..., min_length=1, description="Absolute path to local image file (<= 5MB).")
    alt_text: str = Field(default="image", max_length=120, description="Alt text for returned Markdown snippet.")


class ManageAction(str, Enum):
    CREATE = "create"
    UPDATE = "update"
    DELETE = "delete"


class ManageCategoryInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    action: ManageAction = Field(..., description="Operation: 'create', 'update', or 'delete'.")
    category_id: Optional[int] = Field(default=None, ge=1, description="Required for 'update' and 'delete'.")
    name: Optional[str] = Field(default=None, min_length=1, max_length=100, description="Category name.")
    description: Optional[str] = Field(default=None, description="Optional category description.")
    order: Optional[int] = Field(default=None, description="Optional sort order (smaller appears first).")

    @model_validator(mode="after")
    def validate_action_fields(self) -> "ManageCategoryInput":
        if self.action == ManageAction.CREATE and not self.name:
            raise ValueError("'name' is required when action='create'.")
        if self.action in (ManageAction.UPDATE, ManageAction.DELETE) and self.category_id is None:
            raise ValueError(f"'category_id' is required when action='{self.action.value}'.")
        return self


class ManageTagInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    action: ManageAction = Field(..., description="Operation: 'create', 'update', or 'delete'.")
    tag_id: Optional[int] = Field(default=None, ge=1, description="Required for 'update' and 'delete'.")
    name: Optional[str] = Field(default=None, min_length=1, max_length=50, description="Tag name.")
    color: Optional[str] = Field(
        default=None,
        pattern=r"^#[0-9a-fA-F]{6}$",
        description="Optional hex color (e.g. '#111111').",
    )

    @model_validator(mode="after")
    def validate_action_fields(self) -> "ManageTagInput":
        if self.action == ManageAction.CREATE and not self.name:
            raise ValueError("'name' is required when action='create'.")
        if self.action in (ManageAction.UPDATE, ManageAction.DELETE) and self.tag_id is None:
            raise ValueError(f"'tag_id' is required when action='{self.action.value}'.")
        return self


# ==================== MCP Tools ====================


@mcp.tool(
    name="blog_list_posts",
    annotations={
        "title": "List Blog Posts",
        "readOnlyHint": True,
        "destructiveHint": False,
        "idempotentHint": True,
        "openWorldHint": True,
    },
)
async def blog_list_posts(
    status: str = "all",
    category: Optional[str] = None,
    tag: Optional[str] = None,
    featured_only: bool = False,
    search: Optional[str] = None,
    limit: int = 30,
    offset: int = 0,
) -> str:
    """List blog posts (published and drafts) with filtering and pagination.

    Args:
        status: Filter by status: 'all' (includes drafts), 'published', or 'draft'.
        category: Optional category slug to filter by.
        tag: Optional exact tag name to filter by.
        featured_only: When true, return only featured posts.
        search: Optional keyword matched in title or Markdown content.
        limit: Max posts to return (1-100, default 30).
        offset: Pagination offset (default 0).

    Returns concise metadata without full Markdown bodies; use `blog_get_post` to read body content.
    """
    try:
        params = ListPostsInput(
            status=PostStatusFilter(status),
            category=category,
            tag=tag,
            featured_only=featured_only,
            search=search,
            limit=limit,
            offset=offset,
        )
        client = get_client()
        query: Dict[str, Any] = {"mode": "chef"}
        if params.category:
            query["category"] = params.category
        if params.tag:
            query["tag"] = params.tag
        if params.featured_only:
            query["featured"] = "true"
        if params.search:
            query["search"] = params.search

        raw_posts = await client.request("GET", "/api/blog/posts/", require_auth=True, params=query)
        if params.status == PostStatusFilter.PUBLISHED:
            raw_posts = [p for p in raw_posts if p.get("is_published")]
        elif params.status == PostStatusFilter.DRAFT:
            raw_posts = [p for p in raw_posts if not p.get("is_published")]

        total = len(raw_posts)
        page = raw_posts[params.offset : params.offset + params.limit]
        result = {
            "total": total,
            "count": len(page),
            "offset": params.offset,
            "has_more": params.offset + len(page) < total,
            "posts": [_format_post_summary(p, client) for p in page],
        }
        return json.dumps(result, ensure_ascii=False, indent=2)
    except Exception as exc:
        return _format_error(exc)


@mcp.tool(
    name="blog_get_post",
    annotations={
        "title": "Get Blog Post",
        "readOnlyHint": True,
        "destructiveHint": False,
        "idempotentHint": True,
        "openWorldHint": True,
    },
)
async def blog_get_post(
    post_id: Optional[int] = None,
    slug: Optional[str] = None,
) -> str:
    """Fetch a single blog post with full Markdown content by `post_id` or `slug`.

    Args:
        post_id: Integer post ID (provide either post_id or slug).
        slug: Post URL slug (provide either post_id or slug).

    Reads in chef mode so drafts are accessible and public `view_count` is not incremented.
    """
    try:
        params = GetPostInput(post_id=post_id, slug=slug)
        client = get_client()
        if params.post_id is not None:
            path = f"/api/blog/posts/{params.post_id}/"
        else:
            path = f"/api/blog/posts/by-slug/{quote(params.slug or '', safe='')}/"
        post = await client.request("GET", path, require_auth=True, params={"mode": "chef"})
        return json.dumps(_format_post_detail(post, client), ensure_ascii=False, indent=2)
    except Exception as exc:
        return _format_error(exc)


@mcp.tool(
    name="blog_create_post",
    annotations={
        "title": "Create Blog Post",
        "readOnlyHint": False,
        "destructiveHint": False,
        "idempotentHint": False,
        "openWorldHint": True,
    },
)
async def blog_create_post(
    title: str,
    content: str,
    summary: str = "",
    category_id: Optional[int] = None,
    category_name: Optional[str] = None,
    tag_ids: Optional[List[int]] = None,
    tag_names: Optional[List[str]] = None,
    related_post_ids: Optional[List[int]] = None,
    is_published: bool = False,
    is_featured: bool = False,
    cover_image_path: Optional[str] = None,
) -> str:
    """Create a new blog post (draft by default, or published immediately).

    Args:
        title: Post title (1-200 chars).
        content: Markdown body content (do not repeat `# title` on line 1).
        summary: Optional plain-text summary (max 500 chars, no markdown headings).
        category_id: Optional existing category ID.
        category_name: Optional category name (auto-created if it does not exist).
        tag_ids: Optional list of existing tag IDs.
        tag_names: Optional list of tag names (auto-created if new).
        related_post_ids: Optional list of related post IDs for knowledge graph.
        is_published: True to publish immediately, False to save as draft (default False).
        is_featured: True to pin in top gallery grid (default False).
        cover_image_path: Optional local image path (png/jpg/webp/gif, <=5MB) as cover image.
    """
    try:
        params = CreatePostInput(
            title=title,
            content=content,
            summary=summary,
            category_id=category_id,
            category_name=category_name,
            tag_ids=tag_ids,
            tag_names=tag_names,
            related_post_ids=related_post_ids,
            is_published=is_published,
            is_featured=is_featured,
            cover_image_path=cover_image_path,
        )
        client = get_client()
        payload: Dict[str, Any] = {
            "title": params.title,
            "content": params.content,
            "summary": params.summary,
            "is_published": params.is_published,
            "is_featured": params.is_featured,
        }

        if params.category_id is not None:
            payload["category_id"] = params.category_id
        elif params.category_name:
            payload["category_id"] = await client.resolve_or_create_category_id(params.category_name)

        if params.tag_ids is not None:
            payload["tag_ids"] = params.tag_ids
        elif params.tag_names is not None:
            payload["tag_ids"] = await client.resolve_or_create_tag_ids(params.tag_names)

        if params.related_post_ids is not None:
            payload["related_post_ids"] = params.related_post_ids

        if params.cover_image_path:
            _validate_local_image(params.cover_image_path)

        created = await client.request("POST", "/api/blog/posts/", require_auth=True, json_body=payload)

        if params.cover_image_path:
            created = await client.upload_cover_image(int(created["id"]), params.cover_image_path)

        return json.dumps(
            {"created": True, "post": _format_post_detail(created, client)},
            ensure_ascii=False,
            indent=2,
        )
    except Exception as exc:
        return _format_error(exc)


@mcp.tool(
    name="blog_update_post",
    annotations={
        "title": "Update Blog Post",
        "readOnlyHint": False,
        "destructiveHint": False,
        "idempotentHint": True,
        "openWorldHint": True,
    },
)
async def blog_update_post(
    post_id: int,
    title: Optional[str] = None,
    content: Optional[str] = None,
    summary: Optional[str] = None,
    category_id: Optional[int] = None,
    category_name: Optional[str] = None,
    clear_category: bool = False,
    tag_ids: Optional[List[int]] = None,
    tag_names: Optional[List[str]] = None,
    related_post_ids: Optional[List[int]] = None,
    is_published: Optional[bool] = None,
    is_featured: Optional[bool] = None,
    cover_image_path: Optional[str] = None,
    clear_cover_image: bool = False,
) -> str:
    """Partially update an existing blog post by `post_id`.

    Only explicitly provided fields are modified. Set `is_published=True/False`
    to publish or revert to draft, and use `category_name`/`tag_names` to auto-resolve taxonomy.
    """
    try:
        params = UpdatePostInput(
            post_id=post_id,
            title=title,
            content=content,
            summary=summary,
            category_id=category_id,
            category_name=category_name,
            clear_category=clear_category,
            tag_ids=tag_ids,
            tag_names=tag_names,
            related_post_ids=related_post_ids,
            is_published=is_published,
            is_featured=is_featured,
            cover_image_path=cover_image_path,
            clear_cover_image=clear_cover_image,
        )
        client = get_client()
        payload: Dict[str, Any] = {}

        if params.title is not None:
            payload["title"] = params.title
        if params.content is not None:
            payload["content"] = params.content
        if params.summary is not None:
            payload["summary"] = params.summary
        if params.is_published is not None:
            payload["is_published"] = params.is_published
        if params.is_featured is not None:
            payload["is_featured"] = params.is_featured

        if params.clear_category:
            payload["category_id"] = None
        elif params.category_id is not None:
            payload["category_id"] = params.category_id
        elif params.category_name:
            payload["category_id"] = await client.resolve_or_create_category_id(params.category_name)

        if params.tag_ids is not None:
            payload["tag_ids"] = params.tag_ids
        elif params.tag_names is not None:
            payload["tag_ids"] = await client.resolve_or_create_tag_ids(params.tag_names)

        if params.related_post_ids is not None:
            payload["related_post_ids"] = params.related_post_ids

        if params.clear_cover_image:
            payload["cover_image"] = None

        if params.cover_image_path:
            _validate_local_image(params.cover_image_path)

        if not payload and not params.cover_image_path:
            return "Error: No fields provided to update."

        updated: Optional[Dict[str, Any]] = None
        if payload:
            updated = await client.request(
                "PATCH",
                f"/api/blog/posts/{params.post_id}/",
                require_auth=True,
                json_body=payload,
            )

        if params.cover_image_path:
            updated = await client.upload_cover_image(params.post_id, params.cover_image_path)

        return json.dumps(
            {"updated": True, "post": _format_post_detail(updated or {}, client)},
            ensure_ascii=False,
            indent=2,
        )
    except Exception as exc:
        return _format_error(exc)


@mcp.tool(
    name="blog_delete_post",
    annotations={
        "title": "Delete Blog Post",
        "readOnlyHint": False,
        "destructiveHint": True,
        "idempotentHint": True,
        "openWorldHint": True,
    },
)
async def blog_delete_post(post_id: int) -> str:
    """Permanently delete a blog post by `post_id`."""
    try:
        params = DeletePostInput(post_id=post_id)
        client = get_client()
        existing = await client.request(
            "GET", f"/api/blog/posts/{params.post_id}/", require_auth=True, params={"mode": "chef"}
        )
        await client.request("DELETE", f"/api/blog/posts/{params.post_id}/", require_auth=True)
        return json.dumps(
            {
                "deleted": True,
                "post_id": params.post_id,
                "title": existing.get("title"),
                "slug": existing.get("slug"),
            },
            ensure_ascii=False,
            indent=2,
        )
    except Exception as exc:
        return _format_error(exc)


@mcp.tool(
    name="blog_upload_image",
    annotations={
        "title": "Upload Blog Image",
        "readOnlyHint": False,
        "destructiveHint": False,
        "idempotentHint": False,
        "openWorldHint": True,
    },
)
async def blog_upload_image(file_path: str, alt_text: str = "image") -> str:
    """Upload a local image (PNG/JPG/WEBP/GIF, <=5MB) for embedding in Markdown content.

    Args:
        file_path: Absolute path to local image file.
        alt_text: Alt text for the returned Markdown image snippet.
    """
    try:
        params = UploadImageInput(file_path=file_path, alt_text=alt_text)
        client = get_client()
        data = await client.upload_inline_image(params.file_path)
        url = data.get("url", "")
        return json.dumps(
            {
                "uploaded": True,
                "url": url,
                "markdown": f"![{params.alt_text}]({url})",
            },
            ensure_ascii=False,
            indent=2,
        )
    except Exception as exc:
        return _format_error(exc)


@mcp.tool(
    name="blog_list_categories",
    annotations={
        "title": "List Blog Categories",
        "readOnlyHint": True,
        "destructiveHint": False,
        "idempotentHint": True,
        "openWorldHint": True,
    },
)
async def blog_list_categories() -> str:
    """List all blog categories with their IDs, slugs, descriptions, and published post counts."""
    try:
        client = get_client()
        cats = await client.request("GET", "/api/blog/categories/", require_auth=False)
        cleaned = [
            {
                "id": c.get("id"),
                "name": c.get("name"),
                "slug": c.get("slug"),
                "description": c.get("description") or "",
                "order": c.get("order", 0),
                "post_count": c.get("post_count", 0),
            }
            for c in cats
        ]
        return json.dumps({"count": len(cleaned), "categories": cleaned}, ensure_ascii=False, indent=2)
    except Exception as exc:
        return _format_error(exc)


@mcp.tool(
    name="blog_manage_category",
    annotations={
        "title": "Manage Blog Category",
        "readOnlyHint": False,
        "destructiveHint": True,
        "idempotentHint": False,
        "openWorldHint": True,
    },
)
async def blog_manage_category(
    action: str,
    category_id: Optional[int] = None,
    name: Optional[str] = None,
    description: Optional[str] = None,
    order: Optional[int] = None,
) -> str:
    """Create, update, or delete a blog category.

    Args:
        action: 'create', 'update', or 'delete'.
        category_id: Required for 'update' and 'delete'.
        name: Category name (required for 'create').
        description: Optional description.
        order: Optional sort order (smaller appears first).
    """
    try:
        params = ManageCategoryInput(
            action=ManageAction(action),
            category_id=category_id,
            name=name,
            description=description,
            order=order,
        )
        client = get_client()
        if params.action == ManageAction.CREATE:
            payload: Dict[str, Any] = {"name": params.name}
            if params.description is not None:
                payload["description"] = params.description
            if params.order is not None:
                payload["order"] = params.order
            created = await client.request("POST", "/api/blog/categories/", require_auth=True, json_body=payload)
            return json.dumps({"action": "created", "category": created}, ensure_ascii=False, indent=2)

        if params.action == ManageAction.UPDATE:
            payload = {}
            if params.name is not None:
                payload["name"] = params.name
            if params.description is not None:
                payload["description"] = params.description
            if params.order is not None:
                payload["order"] = params.order
            if not payload:
                return "Error: Provide at least one field ('name', 'description', or 'order') to update."
            updated = await client.request(
                "PATCH", f"/api/blog/categories/{params.category_id}/", require_auth=True, json_body=payload
            )
            return json.dumps({"action": "updated", "category": updated}, ensure_ascii=False, indent=2)

        await client.request("DELETE", f"/api/blog/categories/{params.category_id}/", require_auth=True)
        return json.dumps({"action": "deleted", "category_id": params.category_id}, ensure_ascii=False, indent=2)
    except Exception as exc:
        return _format_error(exc)


@mcp.tool(
    name="blog_list_tags",
    annotations={
        "title": "List Blog Tags",
        "readOnlyHint": True,
        "destructiveHint": False,
        "idempotentHint": True,
        "openWorldHint": True,
    },
)
async def blog_list_tags() -> str:
    """List all blog tags with their IDs, names, colors, and published post counts."""
    try:
        client = get_client()
        tags = await client.request("GET", "/api/blog/tags/", require_auth=False)
        return json.dumps({"count": len(tags), "tags": tags}, ensure_ascii=False, indent=2)
    except Exception as exc:
        return _format_error(exc)


@mcp.tool(
    name="blog_manage_tag",
    annotations={
        "title": "Manage Blog Tag",
        "readOnlyHint": False,
        "destructiveHint": True,
        "idempotentHint": False,
        "openWorldHint": True,
    },
)
async def blog_manage_tag(
    action: str,
    tag_id: Optional[int] = None,
    name: Optional[str] = None,
    color: Optional[str] = None,
) -> str:
    """Create, update, or delete a blog tag.

    Args:
        action: 'create', 'update', or 'delete'.
        tag_id: Required for 'update' and 'delete'.
        name: Tag name (required for 'create').
        color: Optional hex color (e.g. '#111111').
    """
    try:
        params = ManageTagInput(
            action=ManageAction(action),
            tag_id=tag_id,
            name=name,
            color=color,
        )
        client = get_client()
        if params.action == ManageAction.CREATE:
            payload: Dict[str, Any] = {"name": params.name}
            if params.color is not None:
                payload["color"] = params.color
            created = await client.request("POST", "/api/blog/tags/", require_auth=True, json_body=payload)
            return json.dumps({"action": "created", "tag": created}, ensure_ascii=False, indent=2)

        if params.action == ManageAction.UPDATE:
            payload = {}
            if params.name is not None:
                payload["name"] = params.name
            if params.color is not None:
                payload["color"] = params.color
            if not payload:
                return "Error: Provide at least one field ('name' or 'color') to update."
            updated = await client.request(
                "PATCH", f"/api/blog/tags/{params.tag_id}/", require_auth=True, json_body=payload
            )
            return json.dumps({"action": "updated", "tag": updated}, ensure_ascii=False, indent=2)

        await client.request("DELETE", f"/api/blog/tags/{params.tag_id}/", require_auth=True)
        return json.dumps({"action": "deleted", "tag_id": params.tag_id}, ensure_ascii=False, indent=2)
    except Exception as exc:
        return _format_error(exc)


if __name__ == "__main__":
    if "--check" in sys.argv:
        cfg = load_config()
        print(
            json.dumps(
                {
                    "base_url": cfg["base_url"],
                    "env_file": cfg["env_file"],
                    "has_username": bool(cfg["username"]),
                    "has_password": bool(cfg["password"]),
                    "has_token": bool(cfg["token"]),
                },
                indent=2,
            )
        )
        sys.exit(0)
    mcp.run()
