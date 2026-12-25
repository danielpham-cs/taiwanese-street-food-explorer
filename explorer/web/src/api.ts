// The server's JSON (explorer/server.py, explorer/engine.py). Language-neutral: keys, numbers and both names.
import { getUpload } from './lib/uploads'
import type { SearchState } from './lib/search-state'

export type Name = { zh: string; en: string }

export type Nutrients = { kcal: number; protein: number; fat: number; carbs: number; fiber: number; sodium_mg: number }
export type Serving = Nutrients & { source: 'recipe' | 'dish' }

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
}

export type SignalName = 'text→photo' | 'text→recipe' | 'photo→photo' | 'photo→recipe'
export type Signal = { cosine: number; percentile: number }

export type Condition =
  | { type: 'max_minutes' | 'people' | 'max_kcal' | 'min_protein'; value: number; actual: number }
  | { type: 'seafood'; value: boolean; actual: Name[] }
  | { type: 'category'; value: string }
  | { type: 'exclude' | 'include'; value: string[] }

export type Reason =
  | { kind: 'similarity'; signal: SignalName; cosine: number; top: number }
  | { kind: 'ingredient'; matches: { group: string | null; names: Name[] }[] }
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
  | { key: string; kind: 'filter'; type: 'max_minutes' | 'people' | 'max_kcal' | 'min_protein'; value: number }
  | { key: string; kind: 'filter'; type: 'seafood'; value: boolean }
  | { key: string; kind: 'filter'; type: 'category'; value: string }
  | { key: string; kind: 'filter'; type: 'exclude'; value: string }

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
  /** for an uploaded photo: how much it looks like food at all (zero-shot), see FOOD_PROMPTS in engine.py */
  food?: { score: number; looks_like_food: boolean }
  query_photo?: Card
}

export type DishCard = {
  id: string
  zh: string
  en: string
  /** what the dish is also called, e.g. 肉燥飯 for 滷肉飯 (dataset/dishes.json) */
  names: string[]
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

export type Dish = DishCard & { serving: DishServing; recipe_list: Card[] }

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
  steps_en: string[] | null // translated from the Chinese, one per step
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

export type Metrics = { 'hit@1': number; 'p@5': number; mrr: number; 'ndcg@10': number }
/** explorer/eval_results.json: "text/zh/cnclip/<setting>", "photo/clip/<setting>", "hybrid/<setting>", "dish/<model>" … */
export type Evaluation = Record<string, Metrics | { zero_shot: number; neighbours: number; score: number }>

export type Space = {
  recipes: { id: string; dish: string; zh: string; en: string; category: string; title: string }[]
  models: Record<string, {
    label: string
    /** 2-D, 0..1 on both axes */
    photo: [number, number][]
    text: [number, number][]
    /** 3-D, centred, every point within 1 of the centre */
    photo3: [number, number, number][]
    text3: [number, number, number][]
    cosine: { photo_own_text: number; photo_other_text: number; photo_photo: number }
  }>
  /** every recipe photo as a square tile in one image, in the order of recipes, `columns` to a row */
  atlas: { url: string; tile: number; columns: number }
}

/** the model the search uses: auto picks per language, or one model for everything */
export type ModelChoice = 'auto' | 'cnclip' | 'clip'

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
  evaluation: () => get<Evaluation>('/api/eval'),
  space: () => get<Space>('/api/space'),
  fridge: (ingredients: string[]) =>
    fetch('/api/fridge', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ingredients }) })
      .then((r) => json<{ results: FridgeResult[] }>(r)),

  search(state: SearchState): Promise<SearchResponse> {
    const form = new FormData()
    form.set('text', state.q)
    const upload = getUpload(state.upload)
    if (upload) form.set('image', upload.blob, 'query.jpg')
    if (state.like) form.set('photo_of', state.like)
    form.set('model', state.model ?? 'auto')
    form.set('group_by_dish', String(!state.all))
    form.set('exclude_dish_of_photo', String(Boolean(state.others)))
    form.set('ignore', JSON.stringify(state.off))
    const f = state.filters
    form.set('filters', JSON.stringify({
      max_minutes: f.time, people: f.people, max_kcal: f.kcal, seafood: f.seafood || undefined,
      exclude: f.no, include: f.has,
    }))
    form.set('k', String(state.all ? 48 : 24))
    return fetch('/api/search', { method: 'POST', body: form }).then((r) => json<SearchResponse>(r))
  },
}

/** A recipe photo URL at a card-friendly width; the full photo is 512 px on its longest side. */
export const photoAt = (url: string, width: 160 | 320) => `${url}?w=${width}`
export const photoSrcSet = (url: string) => `${url}?w=320 320w, ${url} 512w`
