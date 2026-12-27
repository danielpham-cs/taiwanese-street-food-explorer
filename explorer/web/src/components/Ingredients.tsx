// What the recipe needs, with amounts, grouped into the food itself, seasonings and liquids, and tools. The
// shopping list is the food and seasonings as text, to share or paste into a notes app.
import { Check, ShoppingBasket } from 'lucide-react'
import { useState } from 'react'
import type { Ingredient, Recipe } from '../api'
import { useT } from '../i18n'
import { amount } from '../lib/amount'
import { share } from './DishActions'

export function Ingredients({ recipe }: { recipe: Recipe }) {
  const { t, lang } = useT()
  const [copied, setCopied] = useState(false)
  const of = (...roles: Ingredient['role'][]) => recipe.ingredients.filter((line) => roles.includes(line.role))
  const shoppingList = () => {
    const title = t.dish.shoppingTitle(lang === 'en' ? recipe.dish_en : recipe.dish_zh, recipe.title)
    const lines = of('main', 'coating', 'seasoning')
      .filter((line, i, all) => all.findIndex((other) => other.name === line.name) === i)
      .map((line) => `☐ ${lang === 'en' ? line.en : line.label}  ${amount(line, lang).text}`.trimEnd())
    return [title, ...lines].join('\n')
  }
  const groups: [string, Ingredient[]][] = [
    [t.dish.main, of('main', 'coating')],
    [t.dish.seasoning, of('seasoning', 'liquid')],
    [t.dish.tool, of('tool')],
  ]
  return (
    <section aria-labelledby="ingredients-title" className="rounded-card bg-card p-6 elev-card md:p-8">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="ingredients-title" className="text-[22px] font-extrabold tracking-tight">{t.dish.ingredients}</h2>
        <div className="flex items-center gap-3">
          {recipe.servings && <p className="text-[15px] text-ink-2">{t.dish.people(recipe.servings)}</p>}
          <button
            type="button"
            onClick={async () => {
              const text = shoppingList()
              if (await share(text.split('\n')[0], text)) {
                setCopied(true)
                setTimeout(() => setCopied(false), 2000)
              }
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-fill px-3.5 text-[13px] font-semibold transition hover:bg-fill-2 print:hidden"
          >
            {copied ? <Check size={15} className="text-accent" /> : <ShoppingBasket size={15} />}
            {copied ? t.dish.shoppingCopied : t.dish.shopping}
          </button>
        </div>
      </div>
      {groups.filter(([, lines]) => lines.length).map(([title, lines]) => (
        <div key={title} className="mt-6">
          <h3 className="text-[14px] font-semibold text-ink-2">{title}</h3>
          <ul className="mt-1 divide-y divide-line">
            {lines.map((line, i) => {
              const { text, grams } = amount(line, lang)
              return (
                <li key={`${line.raw}${i}`} className="flex items-baseline justify-between gap-4 py-2.5">
                  <span className="min-w-0 text-[16px] font-medium leading-snug">
                    {lang === 'en' ? line.en : line.label}
                    {lang === 'en' && <span className="ml-2 text-[13px] font-normal text-ink-2">{line.label}</span>}
                    {lang === 'zh' && line.note && <span className="ml-2 text-[13px] font-normal text-ink-2">{line.note}</span>}
                  </span>
                  <span className="shrink-0 text-right text-[15px] tabular">
                    {grams && <span className="mr-2.5 text-[13px] text-ink-2">{grams}</span>}
                    <span className="font-semibold">{text}</span>
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </section>
  )
}
