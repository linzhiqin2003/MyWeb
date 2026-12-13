import tarotApi from '../api/tarot.js'
import { loadJournal, saveJournalEntry } from './useTarotJournal.js'

export function useOracleConversation(s) {
  let pending
  function reset() {
    pending?.abort()
    pending = null
    Object.assign(s, {
      asking: false,
      continuation: '',
      additionError: '',
      questionDraft: '',
      targetIndex: '',
      offer: false,
    })
  }
  reset()
  async function extend(kind, fields) {
    const reading = s.result
    if (!reading?.reading_id || pending) return
    const controller = (pending = new AbortController())
    s.continuation = kind
    s.additionError = ''
    try {
      const { data } = await tarotApi.extend(
        kind,
        { ...fields, reading_id: reading.reading_id },
        controller.signal,
      )
      if (controller !== pending || reading !== s.result) return
      Object.assign(reading, data)
      try {
        saveJournalEntry(reading)
        s.journal = loadJournal()
      } catch {
        s.additionError = '手记空间不足，请导出这次解读。'
      }
      return data
    } catch {
      if (!controller.signal.aborted) s.additionError = '暂时没能续上这次解读。请在原来的浏览器里稍后再试。'
    } finally {
      if (controller === pending) {
        pending = null
        s.continuation = ''
      }
    }
  }
  s.askMore = async () => {
    const question = s.questionDraft.trim()
    const turn_index = s.result.followups.length + 1
    if (!question || turn_index > 3) return
    if (await extend('followup', { question, turn_index })) s.questionDraft = ''
  }
  return { reset, extend }
}
