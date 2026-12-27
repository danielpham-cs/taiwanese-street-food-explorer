// The server's JSON (explorer/server.py, explorer/engine.py). Language-neutral: keys, numbers and both names.
import { readEvents } from './lib/sse'
import { getUpload } from './lib/uploads'
import type { SearchState } from './lib/search-state'

export type Name = { zh: string; en: string }

export type Nutrients = { kcal: number; protein: number; fat: number; carbs: number; fiber: number; sodium_mg: number }
// recipe_kcal: the recipe's own estimate, when it was set aside as implausible
export type Serving = Nutrients & { source: 'recipe' | 'dish'; recipe_kcal?: number }

export type Card = {
  id: string
  title: string
  dish: string
  dish_zh: string
  dish_en: string
  category: string
  photo: string
  minutes: number
  servings: number | null
  serving: Serving
  main_ingredients: Name[]
  dish_recipes: number
  diet: 'vegan' | 'vegetarian' | null // from the recipe's ingredient list
  pungent: boolean // has onion, garlic, scallion, chives or shallots (五辛)
}

export type SignalName = 'text→photo' | 'text→recipe' | 'photo→photo' | 'photo→recipe'
export type Signal = { cosine: number; percentile: number }

export type Condition =
  | { type: 'max_minutes' | 'people' | 'max_kcal' | 'min_protein'; value: number; actual: number }
  | { type: 'seafood'; value: boolean; actual: Name[] }
  | { type: 'category'; value: string }
  | { type: 'exclude' | 'include'; value: string[] }
  | { type: 'diet'; value: 'vegan' | 'vegetarian'; actual: string }
  | { type: 'no_pungent'; value: boolean }

/** A taste or texture of a dish, with the sentence that says so and where it is from (dataset/taste.json). */
export type Taste = { tag: string; zh: string; en: string; quote: string; url: string; source: Name }

export type Reason =
  | { kind: 'similarity'; signal: SignalName; cosine: number; top: number }
  | { kind: 'ingredient'; matches: { group: string | null; names: Name[] }[] }
  | { kind: 'taste'; tags: Taste[] }
  | ({ kind: 'condition' } & Condition)

export type Result = Card & {
  rank: number
  score: number
  signals: Partial<Record<SignalName, Signal>>
  reasons: Reason[]
  dish_matches: number
}

export type Chip =
  | { key: string; kind: 'boost'; type: 'group'; value: string }
  | { key: string; kind: 'boost'; type: 'ing'; value: Name }
  | { key: string; kind: 'boost'; type: 'taste'; value: string }
  | { key: string; kind: 'filter'; type: 'max_minutes' | 'people' | 'max_kcal' | 'min_protein'; value: number }
  | { key: string; kind: 'filter'; type: 'seafood'; value: boolean }
  | { key: string; kind: 'filter'; type: 'category'; value: string }
  | { key: string; kind: 'filter'; type: 'exclude'; value: string }
  | { key: string; kind: 'filter'; type: 'diet'; value: 'vegan' | 'vegetarian' }
  | { key: string; kind: 'filter'; type: 'no_pungent'; value: boolean }

export type ChatTurn = { role: 'user' | 'assistant'; text: string }
export type ChatLink = { dish: string; recipe: string; zh: string; en: string; photo: string }
export type ChatEvent =
  | { type: 'dishes'; dishes: ChatLink[] }
  | { type: 'text'; text: string }
  | { type: 'done'; truncated: boolean }
  | { type: 'error'; code: 'setup' | 'busy' | 'failed' | 'offline' | 'refusal' }
export type ChatRequest = { message: string; history: ChatTurn[]; dish?: string; recipe?: string; lang: string }

export type OffTopic = { looks_like: Name; margin: number }

export type Guess = { dish: string; zh: string; en: string; zero_shot: number; neighbours: number; score: number }

export type SearchResponse = {
  model: string
  models_used: { text: string | null; photo: string | null }
  results: Result[]
  total_matches: number
  total_dishes: number
  parsed: { clip_text: string; chips: Chip[] } | null
  mode: 'text' | 'photo' | 'hybrid' | 'browse'
  dish_guess?: Guess[]
  off_topic: { text?: OffTopic; photo?: OffTopic }
  query_photo?: Card
}

export type DishCard = {
  id: string
  zh: string
  en: string
  category: string
  kcal: number
  recipes: number
  minutes: number
  photo: string
  recipe: string
}

export type Meta = { recipes: number; dishes: DishCard[]; ingredients: Name[] }

export type SoldItem = { name: string; tfda: string; grams: number; kcal: number }

export type DishServing = {
  serving: Nutrients
  grams: number
  items: SoldItem[]
}

export type Dish = DishCard & { names: string[]; serving: DishServing; taste: Taste[]; recipe_list: Card[] }

export type CountNote = { kind: 'no_amount' | 'factor' | 'frying_oil' | string; share?: number }
export type CountedItem = { name: string; raw: string; grams: number | null; tfda: string | null; kcal?: number; note?: CountNote }

export type Ingredient = {
  raw: string
  label: string // the name as the recipe writes it, e.g. 鮮蚵 for 蚵仔
  name: string
  en: string
  role: 'main' | 'coating' | 'seasoning' | 'liquid' | 'tool'
  grams: number | null
  quantity: number | null
  unit: string | null
  note: string | null
  nutrition: CountedItem | null
}

export type Recipe = Card & {
  url: string
  time: { active_minutes: number; waiting_minutes: number; total_minutes: number }
  ingredients: Ingredient[]
  steps: string[]
  nutrition: {
    recipe_total: Nutrients
    recipe_per_serving: Nutrients | null
    servings: number | null
    coverage: number
    added: SoldItem[] // per serving: the rice a topping-only recipe leaves out
    dish_serving: DishServing
  }
  similar: (Card & { similarity: number })[]
}

export type FridgeResult = Card & { have: Name[]; missing: Name[]; share: number }

export type Status = { models: Record<string, boolean> }

async function json<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw new Error(body?.detail ?? `${response.status} ${response.statusText}`)
  }
  return response.json() as Promise<T>
}

const get = <T,>(url: string) => fetch(url).then((r) => json<T>(r))

export const api = {
  meta: () => get<Meta>('/api/meta'),
  status: () => get<Status>('/api/status'),
  dish: (id: string) => get<Dish>(`/api/dish/${encodeURIComponent(id)}`),

  recipe: (id: string) => get<Recipe>(`/api/recipe/${encodeURIComponent(id)}`),
  fridge: (ingredients: string[]) =>
    fetch('/api/fridge', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ingredients }) })
      .then((r) => json<{ results: FridgeResult[] }>(r)),

  search(state: SearchState): Promise<SearchResponse> {
    const form = new FormData()
    form.set('text', state.q)
    const upload = getUpload(state.upload)
    if (upload) form.set('image', upload.blob, 'query.jpg')
    if (state.like) form.set('photo_of', state.like)
    form.set('model', 'auto')
    form.set('group_by_dish', String(!state.all))
    form.set('exclude_dish_of_photo', String(Boolean(state.others)))
    form.set('ignore', JSON.stringify(state.off))
    const f = state.filters
    form.set('filters', JSON.stringify({
      max_minutes: f.time, people: f.people, max_kcal: f.kcal, seafood: f.seafood || undefined,
      exclude: f.no, include: f.has, diet: f.diet, no_pungent: f.noPungent || undefined,
    }))
    form.set('k', String(state.all ? 48 : 24))
    return fetch('/api/search', { method: 'POST', body: form }).then((r) => json<SearchResponse>(r))
  },

  /** The chat box: the reply arrives in pieces (server-sent events, explorer/chat.py). */
  async chat(body: ChatRequest, onEvent: (event: ChatEvent) => void, signal?: AbortSignal): Promise<void> {
    const response = await fetch('/api/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal,
    })
    if (!response.ok) throw new Error(`${response.status} ${response.statusText}`)
    await readEvents<ChatEvent>(response, onEvent)
  },
}

/** A recipe photo URL at a card-friendly width; the full photo is 512 px on its longest side. */
export const photoAt = (url: string, width: 160 | 320) => `${url}?w=${width}`
export const photoSrcSet = (url: string) => `${url}?w=320 320w, ${url} 512w`
