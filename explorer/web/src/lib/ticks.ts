// While cooking: which ingredients and steps of a recipe are crossed off, by their place in the recipe. Kept for the
// browser tab (sessionStorage): a reload in the middle of a recipe keeps them, cooking it again another day starts clean.
import { useEffect, useState } from 'react'

export type Kind = 'ingredients' | 'steps'
type Ticks = Record<Kind, ReadonlySet<number>>

const none: Ticks = { ingredients: new Set(), steps: new Set() }
const key = (recipe: string) => `explorer.ticks.${recipe}`

function load(recipe?: string): Ticks {
  if (!recipe) return none
  try {
    const saved = JSON.parse(sessionStorage.getItem(key(recipe)) ?? 'null') as Record<Kind, number[]> | null
    if (saved) return { ingredients: new Set(saved.ingredients), steps: new Set(saved.steps) }
  } catch {}
  return none
}

export function useTicks(recipe?: string) {
  const [ticks, setTicks] = useState(() => load(recipe))
  const [shown, setShown] = useState(recipe)
  if (shown !== recipe) {
    // another recipe: its own ticks, set while rendering so the old ones never show on it
    setShown(recipe)
    setTicks(load(recipe))
  }

  useEffect(() => {
    if (!recipe) return
    try {
      if (ticks.ingredients.size || ticks.steps.size) {
        sessionStorage.setItem(key(recipe), JSON.stringify({ ingredients: [...ticks.ingredients], steps: [...ticks.steps] }))
      } else {
        sessionStorage.removeItem(key(recipe))
      }
    } catch {}
  }, [recipe, ticks])

  const toggle = (kind: Kind, i: number) =>
    setTicks((previous) => {
      const next = new Set(previous[kind])
      if (!next.delete(i)) next.add(i)
      return { ...previous, [kind]: next }
    })

  return { ...ticks, count: ticks.ingredients.size + ticks.steps.size, toggle, clear: () => setTicks(none) }
}
