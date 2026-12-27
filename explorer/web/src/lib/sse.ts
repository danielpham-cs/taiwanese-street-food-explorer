// Server-sent events from a fetch body: `data: {json}` blocks separated by a blank line. EventSource can't POST,
// so the chat reads its stream this way.

/** Splits what has arrived into whole events; returns them and the unfinished rest. */
export function parseEvents<T>(buffer: string): { events: T[]; rest: string } {
  const events: T[] = []
  const blocks = buffer.replace(/\r\n/g, '\n').split('\n\n')
  const rest = blocks.pop() ?? ''
  for (const block of blocks) {
    const data = block
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).replace(/^ /, ''))
      .join('\n')
    if (data) events.push(JSON.parse(data) as T)
  }
  return { events, rest }
}

export async function readEvents<T>(response: Response, onEvent: (event: T) => void): Promise<void> {
  if (!response.body) return
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += value
    const { events, rest } = parseEvents<T>(buffer)
    buffer = rest
    events.forEach(onEvent)
  }
}
