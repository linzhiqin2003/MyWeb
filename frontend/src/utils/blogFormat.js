/**
 * Pure formatting and content hygiene helpers for the Blog module.
 */

/**
 * Format an ISO date string into compact tabular (2026.04.13) or readable Chinese (2026年4月13日).
 */
export function formatBlogDate(dateStr, style = 'tabular') {
  if (!dateStr) return ''
  const date = new Date(dateStr)
  if (Number.isNaN(date.getTime())) return ''

  const y = date.getFullYear()
  const m = date.getMonth() + 1
  const d = date.getDate()

  if (style === 'long') {
    return `${y}年${m}月${d}日`
  }
  return `${y}.${String(m).padStart(2, '0')}.${String(d).padStart(2, '0')}`
}

/**
 * Strip raw markdown syntax (e.g. leading "## ", blockquotes, bold markers, links)
 * from auto-generated summaries so cards and lists show clean prose.
 */
export function cleanBlogSummary(summary) {
  if (!summary || typeof summary !== 'string') return ''
  const cleaned = summary
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[`*_~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return cleaned
}

/**
 * Check whether a summary is genuinely informative (not empty and not identical to the title).
 */
export function getDisplaySummary(post) {
  if (!post) return ''
  const cleaned = cleanBlogSummary(post.summary)
  if (!cleaned) return ''
  const normTitle = (post.title || '').trim().toLowerCase()
  if (cleaned.toLowerCase() === normTitle) return ''
  return cleaned
}

/**
 * Strip a redundant leading `# Title` heading from markdown content if it duplicates the post title.
 */
export function stripLeadingTitle(markdown, title) {
  if (!markdown || typeof markdown !== 'string') return ''
  const lines = markdown.replace(/^\uFEFF/, '').split('\n')
  let firstNonEmpty = 0
  while (firstNonEmpty < lines.length && lines[firstNonEmpty].trim() === '') {
    firstNonEmpty++
  }
  if (firstNonEmpty >= lines.length) return markdown

  const match = lines[firstNonEmpty].match(/^#\s+(.+?)\s*#*\s*$/)
  if (!match) return markdown

  const h1Text = match[1].trim()
  const target = (title || '').trim()
  if (!target || h1Text === target || h1Text.toLowerCase() === target.toLowerCase()) {
    return lines.slice(firstNonEmpty + 1).join('\n').replace(/^\n+/, '')
  }
  return markdown
}

/**
 * Deterministic 32-bit FNV-1a hash for assigning artwork variants per article.
 */
export function hashSlug(input) {
  const str = String(input || 'post')
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/**
 * Pick one of N monochrome architectural artwork variants deterministically.
 */
export function pickArtworkVariant(post, count = 6) {
  if (!post) return 0
  const key = post.slug || post.title || String(post.id || 0)
  return hashSlug(key) % count
}

/**
 * Split posts into the featured gallery (up to 3) and the remaining newsroom list.
 * - Prioritizes posts with `is_featured === true` (up to 3).
 * - If no posts are explicitly featured, promotes the latest up to 3 posts so the
 *   gallery always stays balanced and intentional.
 */
export function partitionBlogPosts(posts) {
  if (!Array.isArray(posts) || posts.length === 0) {
    return { galleryPosts: [], listPosts: [] }
  }
  const explicitFeatured = posts.filter((p) => p.is_featured)
  const galleryPosts = (explicitFeatured.length > 0 ? explicitFeatured : posts).slice(0, 3)
  const galleryIds = new Set(galleryPosts.map((p) => p.id))
  const listPosts = posts.filter((p) => !galleryIds.has(p.id))
  return { galleryPosts, listPosts }
}
