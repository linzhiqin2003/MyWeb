export const TAROT_HOST = 'tarot.lzqqq.org'
export const TAROT_ORIGIN = 'https://tarot.lzqqq.org'
export const MAIN_ORIGIN = 'https://www.lzqqq.org'

export function currentHostname() {
  return typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : ''
}

export function isTarotHost(hostname = currentHostname()) {
  return hostname.toLowerCase() === TAROT_HOST
}

export function isMainDomain(hostname = currentHostname()) {
  const host = hostname.toLowerCase()
  return host === 'lzqqq.org' || host === 'www.lzqqq.org'
}

export function tarotExternalHref(hostname = currentHostname()) {
  return isMainDomain(hostname) ? TAROT_ORIGIN : ''
}
