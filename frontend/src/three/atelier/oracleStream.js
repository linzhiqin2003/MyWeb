// UTF-8 may split inside a glyph or a record. Dispatch only complete ordered events.
export async function readOracleStream(body, onEvent) {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = '',
    seq = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      buffer += decoder.decode(value, { stream: !done })
      const lines = buffer.split('\n')
      buffer = done ? '' : lines.pop()
      for (const line of lines) {
        if (!line.trim()) continue
        const event = JSON.parse(line)
        if (event.seq !== seq++) throw Error('Discontinuous oracle stream')
        if (event.event === 'done' && event.data?.schema_version === 3) return event.data
        if (
          !['diagnostics', 'opening', 'beats', 'connections', 'synthesis', 'closing', 'folio'].includes(
            event.event,
          )
        ) {
          throw Error('Unexpected oracle event')
        }
        onEvent?.(event.event, event.data)
      }
      if (done || buffer.length > 262144) throw Error('Incomplete oracle stream')
    }
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}
