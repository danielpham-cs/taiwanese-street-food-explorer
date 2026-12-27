import { describe, expect, it } from 'vitest'
import { fromParams, hasQuery, toParams, type SearchState } from '../src/lib/search-state'

describe('search state in the URL', () => {
  it('survives a round trip', () => {
    const state: SearchState = {
      q: '外皮酥脆、裡面有蚵仔',
      upload: 'ab12cd',
      like: 'ytower-B02-0168',
      others: true,
      all: true,
      filters: { time: 30, people: 2, kcal: 450, seafood: true, no: ['豬肉', '香菜'], has: ['蝦'], diet: 'vegan', noPungent: true },
      off: ['group:chicken', 'max_minutes'],
    }
    expect(fromParams(toParams(state))).toEqual(state)
  })
  it('leaves out what is empty', () => {
    expect(toParams({ q: '  ', filters: {}, off: [] }).toString()).toBe('')
  })
  it('ignores bad numbers', () => {
    expect(fromParams(new URLSearchParams('q=x&time=abc&people=-2')).filters).toEqual({})
  })
  it('knows when there is something to search', () => {
    expect(hasQuery(fromParams(new URLSearchParams('time=30')))).toBe(false)
    expect(hasQuery(fromParams(new URLSearchParams('like=ytower-1')))).toBe(true)
  })
})
