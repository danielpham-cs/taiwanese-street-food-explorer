import { describe, expect, it } from 'vitest'
import { en } from '../src/i18n/en'
import { zh } from '../src/i18n/zh'
import { localDay, shiftDay } from '../src/lib/me'

describe('diary days', () => {
  it('step across months and years', () => {
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01')
    expect(shiftDay('2026-03-01', -1)).toBe('2026-02-28')
    expect(shiftDay('2028-03-01', -1)).toBe('2028-02-29')
    expect(shiftDay('2026-12-29', -6)).toBe('2026-12-23')
  })
  it('are written in local time, padded', () => {
    expect(localDay(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05')
  })
})

describe('fortune sticks', () => {
  it('are numbered in Chinese numerals', () => {
    expect(zh.fortune.number(1)).toBe('第一籤')
    expect(zh.fortune.number(10)).toBe('第十籤')
    expect(zh.fortune.number(16)).toBe('第十六籤')
    expect(zh.fortune.number(20)).toBe('第二十籤')
    expect(zh.fortune.number(58)).toBe('第五十八籤')
  })
  it('have a verse of four seven-character lines in Chinese, and as many in English', () => {
    expect(en.fortune.verses).toHaveLength(zh.fortune.verses.length)
    for (const verse of zh.fortune.verses) {
      expect(verse.lines).toHaveLength(4)
      for (const line of verse.lines) expect([...line]).toHaveLength(7)
    }
    for (const verse of en.fortune.verses) expect(verse.lines).toHaveLength(4)
  })
})
