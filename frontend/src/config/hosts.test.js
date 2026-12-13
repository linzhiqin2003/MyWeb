import test from 'node:test'
import assert from 'node:assert/strict'
import { isMainDomain, isTarotHost, tarotExternalHref, TAROT_ORIGIN } from './hosts.js'

test('host detection cleanly separates tarot subdomain, main domain, and local dev', () => {
  assert.equal(isTarotHost('tarot.lzqqq.org'), true)
  assert.equal(isTarotHost('TAROT.LZQQQ.ORG'), true)
  assert.equal(isTarotHost('www.lzqqq.org'), false)
  assert.equal(isTarotHost('localhost'), false)

  assert.equal(isMainDomain('www.lzqqq.org'), true)
  assert.equal(isMainDomain('lzqqq.org'), true)
  assert.equal(isMainDomain('tarot.lzqqq.org'), false)
  assert.equal(isMainDomain('localhost'), false)

  assert.equal(tarotExternalHref('www.lzqqq.org'), TAROT_ORIGIN)
  assert.equal(tarotExternalHref('lzqqq.org'), TAROT_ORIGIN)
  assert.equal(tarotExternalHref('localhost'), '')
  assert.equal(tarotExternalHref('127.0.0.1'), '')
})
