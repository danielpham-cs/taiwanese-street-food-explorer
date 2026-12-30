// Every dish on the home page, by category: a tile each with its photo, its names and how many recipes it has.
// The category picked is in the address (?c=noodles), so coming back from a dish finds the same list.
import type { CSSProperties } from 'react'
import { Link, useSearchParams } from 'react-router'
import type { DishCard } from '../api'
import { useT } from '../i18n'
import { cn } from '../lib/cn'
import { Ornament } from './Ornament'
import { Photo } from './Photo'

export function DishBrowser({ dishes }: { dishes: DishCard[] }) {
  const { t, name, other } = useT()
  const [params, setParams] = useSearchParams()

  // categories with the most dishes first, and in each the dishes with the most recipes first
  const counts = new Map<string, number>()
  for (const dish of dishes) counts.set(dish.category, (counts.get(dish.category) ?? 0) + 1)
  const categories = [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)!)
  const sorted = [...dishes].sort((a, b) => categories.indexOf(a.category) - categories.indexOf(b.category) || b.recipes - a.recipes)
  const asked = params.get('c')
  const category = asked && counts.has(asked) ? asked : null
  const shown = category ? sorted.filter((dish) => dish.category === category) : sorted

  const pick = (next: string | null) => {
    const changed = new URLSearchParams(params)
    if (next) changed.set('c', next)
    else changed.delete('c')
    setParams(changed, { replace: true, preventScrollReset: true })
  }
  const chip = (key: string | null, label: string, count: number) => (
    <button
      key={key ?? 'all'}
      type="button"
      onClick={() => pick(key)}
      aria-pressed={category === key}
      className={cn(
        'h-10 shrink-0 rounded-full px-4 text-[14px] font-semibold transition',
        category === key ? 'seal' : 'bg-card text-ink elev-card hover:bg-fill',
      )}
    >
      {label}
      <span className={cn('ml-1.5 font-medium tabular', category === key ? 'opacity-70' : 'text-ink-2')}>{count}</span>
    </button>
  )

  return (
    <section aria-labelledby="browse-title" className="mx-auto mt-14 max-w-6xl px-5 md:mt-20 md:px-8">
      <h2 id="browse-title" className="text-[26px] font-extrabold leading-tight tracking-tight md:text-[32px]">
        {t.home.browseTitle(dishes.length)}
      </h2>
      <Ornament className="mt-2.5" />
      <p className="mt-2 text-[15px] text-ink-2">{t.home.browseSub}</p>
      <div
        role="group"
        aria-label={t.home.browseLabel}
        className="no-scrollbar -mx-5 mt-5 flex gap-2 overflow-x-auto px-5 py-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0"
      >
        {chip(null, t.home.all, dishes.length)}
        {categories.map((key) => chip(key, t.categories[key] ?? key, counts.get(key)!))}
      </div>
      <ul key={category ?? 'all'} className="mt-6 grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 md:grid-cols-4 md:gap-x-5 lg:grid-cols-6">
        {shown.map((dish, i) => (
          <li key={dish.id} className="rise min-w-0" style={{ '--i': Math.min(i, 12) } as CSSProperties}>
            <Link to={`/dish/${dish.id}`} className="group block rounded-tile">
              <span className="block rounded-[calc(var(--radius-tile)+5px)] photo-card transition-shadow duration-300 group-hover:elev-lift">
              <span className="framed relative block aspect-[4/3] overflow-hidden rounded-tile bg-fill">
                <Photo
                  src={dish.photo}
                  alt=""
                  sizes="(min-width: 1024px) 180px, (min-width: 768px) 25vw, (min-width: 640px) 33vw, 50vw"
                  className="transition-transform duration-700 ease-[var(--ease-soft)] group-hover:scale-[1.04]"
                />
                <span className="absolute bottom-2 left-2 rounded-full bg-card/90 px-2 py-0.5 text-[11px] font-semibold text-ink tabular backdrop-blur">
                  {t.results.recipesN(dish.recipes)}
                </span>
              </span>
              </span>
              <span className="mt-2.5 line-clamp-2 px-0.5 text-[16px] font-bold leading-tight">{name(dish)}</span>
              <span className="mt-0.5 block truncate px-0.5 text-[13px] text-ink-2">{other(dish)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
