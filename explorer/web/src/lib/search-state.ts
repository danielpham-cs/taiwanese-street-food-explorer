// A search lives in the URL, so it can be shared, reloaded, and walked back with the browser's Back button.
//   /search?q=蚵仔&time=30&people=2&diet=vegan&nopungent=1&no=豬肉,香菜&off=group:chicken&img=ab12cd&like=ytower-B02-0168&others=1&all=1&model=clip
import { DIETS, type Diet } from '../api'

export type Filters = {
  time?: number // ready within, minutes
  people?: number // serves at least
  kcal?: number // per serving, at most
  seafood?: boolean
  no?: string[] // ingredients to leave out
  has?: string[] // ingredients it must have
  diet?: Diet // each takes its own label and the stricter ones
  noPungent?: boolean // no onion, garlic, scallion, chives, shallots (old links)
}

export type SearchState = {
  q: string
  upload?: string // id of a photo the person added (kept in memory, see uploads.ts)
  like?: string // a recipe whose photo is the query ("find similar-looking dishes")
  others?: boolean // with `like`: leave out the photo's own dish
  all?: boolean // every recipe instead of one card per dish
  model?: 'cnclip' | 'clip' // one model for text and photos; absent means auto (per language)
  filters: Filters
  off: string[] // chips read from the sentence that the person switched off
}

export const emptySearch: SearchState = { q: '', filters: {}, off: [] }

const list = (value: string | null) => (value ? value.split(',').map((w) => w.trim()).filter(Boolean) : undefined)
const number = (value: string | null) => {
  const n = value ? Number(value) : NaN
  return Number.isFinite(n) && n > 0 ? n : undefined
}

export function fromParams(params: URLSearchParams): SearchState {
  const filters: Filters = {}
  const time = number(params.get('time'))
  const people = number(params.get('people'))
  const kcal = number(params.get('kcal'))
  if (time) filters.time = time
  if (people) filters.people = people
  if (kcal) filters.kcal = kcal
  if (params.get('seafood') === '1') filters.seafood = true
  const diet = params.get('diet')
  if (DIETS.includes(diet as Diet)) filters.diet = diet as Diet
  if (params.get('nopungent') === '1') filters.noPungent = true
  const no = list(params.get('no'))
  const has = list(params.get('has'))
  if (no?.length) filters.no = no
  if (has?.length) filters.has = has
  const state: SearchState = { q: params.get('q') ?? '', filters, off: list(params.get('off')) ?? [] }
  const upload = params.get('img')
  const like = params.get('like')
  if (upload) state.upload = upload
  if (like) state.like = like
  if (params.get('others') === '1') state.others = true
  if (params.get('all') === '1') state.all = true
  const model = params.get('model')
  if (model === 'cnclip' || model === 'clip') state.model = model
  return state
}

export function toParams(state: SearchState): URLSearchParams {
  const params = new URLSearchParams()
  if (state.q.trim()) params.set('q', state.q.trim())
  if (state.upload) params.set('img', state.upload)
  if (state.like) params.set('like', state.like)
  if (state.others) params.set('others', '1')
  if (state.all) params.set('all', '1')
  if (state.model) params.set('model', state.model)
  const f = state.filters
  if (f.time) params.set('time', String(f.time))
  if (f.people) params.set('people', String(f.people))
  if (f.kcal) params.set('kcal', String(f.kcal))
  if (f.seafood) params.set('seafood', '1')
  if (f.diet) params.set('diet', f.diet)
  if (f.noPungent) params.set('nopungent', '1')
  if (f.no?.length) params.set('no', f.no.join(','))
  if (f.has?.length) params.set('has', f.has.join(','))
  if (state.off.length) params.set('off', state.off.join(','))
  return params
}

export const searchHref = (state: Partial<SearchState>) => `/search?${toParams({ ...emptySearch, ...state }).toString()}`

export const hasQuery = (state: SearchState) => Boolean(state.q.trim() || state.upload || state.like)
