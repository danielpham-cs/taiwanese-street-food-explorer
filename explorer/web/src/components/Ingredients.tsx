// What the recipe needs, with amounts, grouped into the food itself, seasonings and liquids, and tools. While
// cooking, a tap crosses a line off (lib/ticks.ts); on paper every line prints with an empty box to tick by hand.
// The shopping list is the food and seasonings as text, to share or paste into a notes app.
import { Check, ShoppingBasket } from 'lucide-react'
import { useState } from 'react'
import type { Ingredient, Recipe } from '../api'
import { useT } from '../i18n'
import { amount } from '../lib/amount'
import { cn } from '../lib/cn'
import { share } from './DishActions'
import { Star } from './Ornament'

/** The round box of a line or a step that can be ticked; a tick shows on screen only. */
export function TickBox({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid size-[22px] shrink-0 place-items-center rounded-full border-2 transition-colors print:border-ink-3 print:bg-transparent',
        on ? 'border-ink bg-ink text-on-ink' : 'border-ink-3 text-transparent group-hover:border-ink-2',
      )}
    >
      <Check size={14} strokeWidth={3} className="print:hidden" />
    </span>
  )
}

type Line = { line: Ingredient; i: number }

export function Ingredients({ recipe, done, onToggle }: { recipe: Recipe; done: ReadonlySet<number>; onToggle: (i: number) => void }) {
  const { t, lang } = useT()
  const [copied, setCopied] = useState(false)
  // a line keeps its place in recipe.ingredients, which is what a tick remembers
  const lines: Line[] = recipe.ingredients.map((line, i) => ({ line, i }))
  const of = (...roles: Ingredient['role'][]) => lines.filter(({ line }) => roles.includes(line.role))
  const shoppingList = () => {
    const title = t.dish.shoppingTitle(lang === 'en' ? recipe.dish_en : recipe.dish_zh, recipe.title)
    const items = of('main', 'coating', 'seasoning')
      .map(({ line }) => line)
      .filter((line, i, all) => all.findIndex((other) => other.name === line.name) === i)
      .map((line) => `☐ ${lang === 'en' ? line.en : line.label}  ${amount(line, lang).text}`.trimEnd())
    return [title, ...items].join('\n')
  }
  const groups: [string, Line[]][] = [
    [t.dish.main, of('main', 'coating')],
    [t.dish.seasoning, of('seasoning', 'liquid')],
    [t.dish.tool, of('tool')],
  ]
  return (
    <section aria-labelledby="ingredients-title" className="rounded-card bg-card p-6 elev-card md:p-8 print:p-0">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="ingredients-title" className="flex items-center gap-2 text-[22px] font-extrabold tracking-tight"><Star />{t.dish.ingredients}</h2>
        <div className="flex items-baseline gap-3">
          <p className="text-right text-[15px] text-ink-2">
            {done.size > 0 && <span className="font-semibold text-ink print:hidden">{t.dish.ready(done.size, lines.length)} · </span>}
            {recipe.servings && t.dish.people(recipe.servings)}
          </p>
          <button
            type="button"
            onClick={async () => {
              const text = shoppingList()
              if (await share(text.split('\n')[0], text)) {
                setCopied(true)
                setTimeout(() => setCopied(false), 2000)
              }
            }}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 self-center rounded-full bg-fill px-3.5 text-[13px] font-semibold transition hover:bg-fill-2 print:hidden"
          >
            {copied ? <Check size={15} className="text-accent" /> : <ShoppingBasket size={15} />}
            {copied ? t.dish.shoppingCopied : t.dish.shopping}
          </button>
        </div>
      </div>
      {groups.filter(([, items]) => items.length).map(([title, items]) => (
        <div key={title} className="mt-6">
          <h3 className="text-[14px] font-semibold text-ink-2 print:break-after-avoid">{title}</h3>
          <ul className="mt-1 divide-y divide-line">
            {items.map(({ line, i }) => {
              const { text, grams } = amount(line, lang)
              const on = done.has(i)
              const crossed = on && 'text-ink-3 line-through print:text-ink print:no-underline'
              return (
                <li key={`${line.raw}${i}`} className="break-inside-avoid">
                  <label className="group flex cursor-pointer items-baseline gap-3 rounded-lg py-2.5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent">
                    <input type="checkbox" checked={on} onChange={() => onToggle(i)} className="sr-only" />
                    <span className="self-start pt-px"><TickBox on={on} /></span>
                    <span className={cn('min-w-0 flex-1 text-[16px] font-medium leading-snug transition-colors', crossed)}>
                      {lang === 'en' ? line.en : line.label}
                      {lang === 'en' && <span className="ml-2 text-[13px] font-normal text-ink-2">{line.label}</span>}
                      {lang === 'zh' && line.note && <span className="ml-2 text-[13px] font-normal text-ink-2">{line.note}</span>}
                    </span>
                    <span className={cn('shrink-0 text-right text-[15px] tabular transition-colors', crossed)}>
                      {grams && <span className="mr-2.5 text-[13px] text-ink-2">{grams}</span>}
                      <span className="font-semibold">{text}</span>
                    </span>
                  </label>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </section>
  )
}
