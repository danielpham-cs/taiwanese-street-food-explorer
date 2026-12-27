import { describe, expect, it } from 'vitest'
import { parseEvents } from '../src/lib/sse'

describe('server-sent events', () => {
  it('give whole events and keep the unfinished rest', () => {
    const { events, rest } = parseEvents<{ type: string; text?: string }>('data: {"type":"text","text":"蚵"}\n\ndata: {"type":"te')
    expect(events).toEqual([{ type: 'text', text: '蚵' }])
    expect(rest).toBe('data: {"type":"te')
  })
  it('read CRLF and several events at once', () => {
    const { events, rest } = parseEvents<{ type: string }>('data: {"type":"a"}\r\n\r\ndata: {"type":"b"}\r\n\r\n')
    expect(events.map((e) => e.type)).toEqual(['a', 'b'])
    expect(rest).toBe('')
  })
})
