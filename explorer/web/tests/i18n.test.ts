import { describe, expect, it } from 'vitest'
import { en } from '../src/i18n/en'
import { zh } from '../src/i18n/zh'

const keys = (value: unknown, prefix = ''): string[] =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? Object.entries(value).flatMap(([key, inner]) => keys(inner, `${prefix}${key}.`))
    : [prefix.slice(0, -1)]

describe('translations', () => {
  it('have the same entries in both languages', () => {
    expect(keys(en).sort()).toEqual(keys(zh).sort())
  })
  it('have as many suggestions and quick exclusions in both', () => {
    expect(en.suggestions).toHaveLength(zh.suggestions.length)
    expect(en.filters.quickExclude).toHaveLength(zh.filters.quickExclude.length)
    expect(en.home.fridgeSample).toHaveLength(zh.home.fridgeSample.length)
  })
  it('write numbers into sentences', () => {
    expect(zh.results.dishes(12)).toBe('12 道料理')
    expect(en.results.dishes(1)).toBe('1 dish')
    expect(en.results.dishes(12)).toBe('12 dishes')
  })
})

describe('durations', () => {
  it('read as minutes, hours or days', () => {
    expect(zh.results.minutes(42)).toBe('42 分鐘')
    expect(zh.results.minutes(532)).toBe('9 小時')
    expect(zh.results.minutes(510)).toBe('8.5 小時')
    expect(en.results.minutes(1475)).toBe('1 day')
    expect(en.results.minutes(3000)).toBe('2 days')
    expect(zh.results.minutes(1475)).toBe('1 天')
    expect(en.results.minutes(90)).toBe('1.5 h')
  })
})
