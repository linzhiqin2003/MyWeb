import axios from 'axios'
import { readOracleStream } from '../three/atelier/oracleStream.js'

const baseURL = '/api/tarot'

const apiClient = axios.create({
  timeout: 5000,
  baseURL,
  headers: {
    'Content-Type': 'application/json',
  },
})

const tarotApi = {
  getCards() {
    return apiClient.get('/cards/')
  },
  getCard(id) {
    return apiClient.get(`/cards/${id}/`)
  },
  getSpreads() {
    return apiClient.get('/spreads/')
  },
  getDaily(date) {
    return apiClient.get('/daily/', { params: date ? { date } : {} })
  },
  intake(question, signal) {
    return apiClient.post('/intake/', { question, silent: false }, { signal, timeout: 9000 })
  },
  divine(
    question,
    cards,
    spreadType,
    mode = 'ritual',
    { persist = true, signal, allowReversed = true, silent = false, onEvent } = {},
  ) {
    const payload = {
      question: silent ? '' : question,
      silent,
      cards,
      spread_type: spreadType,
      mode,
      persist,
      allow_reversed: allowReversed,
    }
    const sync = () => apiClient.post('/divine/', payload, { timeout: 90000, signal })
    if (!onEvent || !globalThis.ReadableStream) return sync()
    let spoken = false
    return this.stream(payload, signal, (key, data) => {
      if (key === 'opening') spoken = true
      onEvent(key, data)
    }).catch((error) => {
      if (spoken) throw Object.assign(error, { interrupted: true })
      if (signal?.aborted || error.rejected) throw error
      return sync()
    })
  },
  async stream(payload, signal, onEvent) {
    const controller = new AbortController()
    const abort = () => controller.abort()
    signal?.addEventListener('abort', abort, { once: true })
    const timer = setTimeout(abort, 90000)
    try {
      const response = await fetch(baseURL + '/divine-stream/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify(payload),
      })
      if (!response.ok) throw Object.assign(Error('Reading unavailable'), { rejected: response.status === 400 })
      return { data: await readOracleStream(response.body, onEvent) }
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
    }
  },
  extend(path, payload, signal) {
    return apiClient.post('/' + path + '/', payload, { signal, timeout: 45000 })
  },
  commitReading(payload) {
    return apiClient.post('/commit/', payload)
  },
}

export default tarotApi
