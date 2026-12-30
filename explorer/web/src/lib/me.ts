// The account and the food diary (explorer/diary.py): who is logged in, their day, their 小吃護照. The login is an
// HttpOnly cookie the server sets, so the page never holds the password or the token.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Nutrients } from '../api'

export type Macro = 'protein' | 'fat' | 'carbs'
export const MACROS: Macro[] = ['protein', 'fat', 'carbs']
export type Totals = { kcal: number; protein: number; fat: number; carbs: number }
export type Activity = 'sedentary' | 'light' | 'moderate' | 'active' | 'very'
export type Goal = 'lose' | 'keep' | 'gain'
export type Profile = { sex: 'male' | 'female'; age: number; height: number; weight: number; activity: Activity; goal: Goal }
export type Targets = Totals & { shares: Record<Macro, number>; resting: number; bmi: number }
export type User = { id: number; username: string }
export type Me = { user: User | null; profile: Profile | null; targets: Targets | null }

export type Meal = Totals & {
  id: number
  at: number
  source: 'site' | 'photo' | 'claude' | 'manual'
  dish: string | null
  name_zh: string
  name_en: string
  portion: number
  photo?: string
}
export type Suggestion = { dish: string; zh: string; en: string; photo: string; category: string; serving: Totals; fills: Macro; score: number }
export type Day = {
  day: string
  meals: Meal[]
  eaten: Totals
  targets: Targets | null
  left: Totals | null
  /** kcal eaten on each of the 7 days up to this one that has meals */
  week: Record<string, number>
  suggestions: Suggestion[]
}

export type MealGuess = { dish: string; zh: string; en: string; score: number; serving: Totals; grams: number; photo: string }
export type Estimate = Totals & {
  is_food: boolean
  name_zh: string
  name_en: string
  items: { name_zh: string; name_en: string; grams: number }[]
  confidence: 'low' | 'medium' | 'high'
  note_zh: string
  note_en: string
}
export type EstimateResult = {
  kind: 'site' | 'claude' | 'error'
  food: number
  looks_like_food: boolean
  guesses: MealGuess[]
  match: MealGuess | null
  estimate?: Estimate
  /** as the chat's: setup, busy, offline, refusal, failed */
  error?: string
}
export type Passport = { stamps: Record<string, { ate?: number; cooked?: number }> }

export type NewMeal =
  | { day: string; dish: string; portion: number; source?: 'site' | 'photo' }
  | ({ day: string; name_zh: string; name_en?: string; portion: number; source: 'claude' | 'manual' } & Totals)

/** An error the page can word: the server's code (taken, wrong, locked, login …) or the HTTP status. */
export class MeError extends Error {
  constructor(public code: string, public status: number) {
    super(code)
  }
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init)
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw new MeError(typeof body?.detail === 'string' ? body.detail : String(response.status), response.status)
  }
  return response.json() as Promise<T>
}

const send = <T,>(url: string, method: string, body?: unknown) =>
  call<T>(url, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })

export const meApi = {
  me: () => call<Me>('/api/me'),
  register: (username: string, password: string) => send<Me>('/api/auth/register', 'POST', { username, password }),
  login: (username: string, password: string) => send<Me>('/api/auth/login', 'POST', { username, password }),
  logout: () => send<Me>('/api/auth/logout', 'POST'),
  saveProfile: (profile: Profile) => send<Me>('/api/me/profile', 'PUT', profile),
  day: (day: string) => call<Day>(`/api/me/day/${day}`),
  addMeal: (meal: NewMeal) => send<{ id: number; new_stamp: string | null }>('/api/me/meals', 'POST', meal),
  deleteMeal: (id: number) => send<{ ok: true }>(`/api/me/meals/${id}`, 'DELETE'),
  estimate: (photo: Blob, claude = false) => {
    const form = new FormData()
    form.set('image', photo, 'meal.jpg')
    form.set('claude', String(claude))
    return call<EstimateResult>('/api/me/estimate', { method: 'POST', body: form })
  },
  passport: () => call<Passport>('/api/me/passport'),
  stamp: (dish: string, kind: 'ate' | 'cooked' = 'cooked') => send<{ new: boolean }>('/api/me/stamps', 'POST', { dish, kind }),
}

/** Today in the visitor's own time zone, as the diary's days are: YYYY-MM-DD. */
export function today(offset = 0): string {
  const date = new Date()
  date.setDate(date.getDate() + offset)
  return localDay(date)
}

export function localDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function shiftDay(day: string, by: number): string {
  const [y, m, d] = day.split('-').map(Number)
  return localDay(new Date(y, m - 1, d + by))
}

export const totalsOf = (n: Pick<Nutrients, 'kcal' | 'protein' | 'fat' | 'carbs'>): Totals => ({ kcal: n.kcal, protein: n.protein, fat: n.fat, carbs: n.carbs })

export function useMe() {
  return useQuery({ queryKey: ['me'], queryFn: meApi.me, staleTime: 60_000 })
}

/** Log in, register, log out or save the profile: the answer is the new `me`, and the diary is asked again. */
export function useAccount() {
  const client = useQueryClient()
  const done = (me: Me) => {
    client.setQueryData(['me'], me)
    client.invalidateQueries({ queryKey: ['day'] })
    client.invalidateQueries({ queryKey: ['passport'] })
  }
  return {
    login: useMutation({ mutationFn: ({ username, password }: { username: string; password: string }) => meApi.login(username, password), onSuccess: done }),
    register: useMutation({ mutationFn: ({ username, password }: { username: string; password: string }) => meApi.register(username, password), onSuccess: done }),
    logout: useMutation({ mutationFn: meApi.logout, onSuccess: () => { client.removeQueries({ queryKey: ['day'] }); client.removeQueries({ queryKey: ['passport'] }); client.setQueryData(['me'], { user: null, profile: null, targets: null }) } }),
    saveProfile: useMutation({ mutationFn: meApi.saveProfile, onSuccess: done }),
  }
}

export function useDay(day: string, enabled: boolean) {
  return useQuery({ queryKey: ['day', day], queryFn: () => meApi.day(day), enabled })
}

export function useMeals() {
  const client = useQueryClient()
  const changed = () => {
    client.invalidateQueries({ queryKey: ['day'] })
    client.invalidateQueries({ queryKey: ['passport'] })
  }
  return {
    add: useMutation({ mutationFn: meApi.addMeal, onSuccess: changed }),
    remove: useMutation({ mutationFn: meApi.deleteMeal, onSuccess: changed }),
  }
}

export function usePassport(enabled: boolean) {
  return useQuery({ queryKey: ['passport'], queryFn: meApi.passport, enabled })
}
