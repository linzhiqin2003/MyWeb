import test from 'node:test'
import assert from 'node:assert/strict'
import {
  formatBlogDate,
  cleanBlogSummary,
  getDisplaySummary,
  stripLeadingTitle,
  pickArtworkVariant,
  partitionBlogPosts,
} from '../blogFormat.js'

test('formatBlogDate formats tabular and long Chinese dates safely', () => {
  assert.equal(formatBlogDate('2026-04-13T10:20:00Z', 'tabular'), '2026.04.13')
  assert.equal(formatBlogDate('2026-04-13T10:20:00Z', 'long'), '2026年4月13日')
  assert.equal(formatBlogDate('', 'tabular'), '')
  assert.equal(formatBlogDate('not-a-date', 'tabular'), '')
})

test('cleanBlogSummary strips markdown headings, links, and formatting syntax', () => {
  assert.equal(cleanBlogSummary('## 为什么需要一个协议'), '为什么需要一个协议')
  assert.equal(
    cleanBlogSummary('> 回到 [总览](./README.md) 与 **重点** `code`'),
    '回到 总览 与 重点 code'
  )
  assert.equal(cleanBlogSummary('   '), '')
})

test('getDisplaySummary suppresses summaries that merely repeat the title', () => {
  assert.equal(
    getDisplaySummary({ title: 'Docker：把整个环境装进箱子', summary: '# Docker：把整个环境装进箱子' }),
    ''
  )
  assert.equal(
    getDisplaySummary({ title: '随笔', summary: '关于思考与表达的一点记录。' }),
    '关于思考与表达的一点记录。'
  )
})

test('stripLeadingTitle removes only matching leading H1 headings', () => {
  const md = '# WSGI 与 ASGI\n\n## 为什么需要一个协议\n\n正文内容'
  assert.equal(
    stripLeadingTitle(md, 'WSGI 与 ASGI'),
    '## 为什么需要一个协议\n\n正文内容'
  )
  const other = '# 另一个标题\n\n正文'
  assert.equal(stripLeadingTitle(other, 'WSGI 与 ASGI'), other)
})

test('partitionBlogPosts prioritizes featured posts and falls back to latest 3', () => {
  const plain = [1, 2, 3, 4, 5].map((id) => ({ id, is_featured: false }))
  const r1 = partitionBlogPosts(plain)
  assert.deepEqual(r1.galleryPosts.map((p) => p.id), [1, 2, 3])
  assert.deepEqual(r1.listPosts.map((p) => p.id), [4, 5])

  const mixed = [
    { id: 1, is_featured: false },
    { id: 2, is_featured: true },
    { id: 3, is_featured: false },
    { id: 4, is_featured: true },
  ]
  const r2 = partitionBlogPosts(mixed)
  assert.deepEqual(r2.galleryPosts.map((p) => p.id), [2, 4])
  assert.deepEqual(r2.listPosts.map((p) => p.id), [1, 3])

  assert.deepEqual(partitionBlogPosts([]), { galleryPosts: [], listPosts: [] })
})

test('pickArtworkVariant is deterministic and within range', () => {
  const a = pickArtworkVariant({ id: 13, slug: 'wsgi-asgi' }, 6)
  const b = pickArtworkVariant({ id: 13, slug: 'wsgi-asgi' }, 6)
  assert.equal(a, b)
  assert.ok(a >= 0 && a < 6)
})
