// Which dish a text search is clearly about, for the card above the results (components/DishAnswer.tsx).
import type { DishCard, Result } from '../api'

/** How far ahead the top dish must be, as its score over the next dish's. On the labelled queries in
 *  explorer/eval_queries.json, every top dish this far ahead was a right answer; the first wrong one was 1.22× ahead. */
export const CLEAR_LEAD = 1.3

export type DishAnswer = { dish: DishCard; why: 'named' | 'lead' }

/** The names a query can use: Chinese, English, what the dish is also called, and the English without "Tainan" or
 *  "Taiwanese" in front ("beef soup" for Tainan beef soup). */
function namesOf(dish: DishCard): string[] {
  const en = dish.en.toLowerCase()
  return [dish.zh, ...dish.names, en, en.replace(/^(tainan|taiwanese) /, '')]
}

const bare = (text: string) => text.toLowerCase().replace(/[\s\p{P}]/gu, '')

/** The dish the query names. The longest name wins: 清蒸肉圓 is the steamed ba-wan, not 肉圓, the fried one. */
export function namedDish(query: string, dishes: DishCard[]): DishCard | undefined {
  const text = query.toLowerCase()
  let best: DishCard | undefined
  let longest = 0
  for (const dish of dishes) {
    for (const name of namesOf(dish)) {
      if (name.length > longest && text.includes(name)) {
        best = dish
        longest = name.length
      }
    }
  }
  return best
}

/** The dish a text search is clearly about: the one the query names, when it comes first or the query is nothing but
 *  its name (肉燥飯 finds 米糕 first, but asks for 滷肉飯); otherwise the top result's dish when it is far ahead of the
 *  next. A query that names one dish as part of another (有滷蛋的便當 names 滷蛋) gets no card unless the dish it
 *  finds first is far ahead. Either view works: by dish, or every recipe, where a dish's first recipe is its best. */
export function dishAnswer(query: string, results: Result[], dishes: DishCard[]): DishAnswer | null {
  const [top] = results
  if (!top) return null
  const named = namedDish(query, dishes)
  const found = named && results.some((r) => r.dish === named.id) // not taken away by a condition
  if (named && found && (top.dish === named.id || namesOf(named).some((name) => bare(name) === bare(query)))) {
    return { dish: named, why: 'named' }
  }
  const dish = dishes.find((d) => d.id === top.dish)
  const next = results.find((r) => r.dish !== top.dish)
  const lead = !next || next.score <= 0 ? top.score > 0 : top.score >= CLEAR_LEAD * next.score
  return dish && lead ? { dish, why: 'lead' } : null
}
