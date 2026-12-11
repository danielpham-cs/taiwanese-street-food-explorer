// What the recipe needs, with amounts, grouped into the food itself, seasonings and liquids, and tools.
import type { Ingredient, Recipe } from '../api'
import { useT } from '../i18n'
import { amount } from '../lib/amount'

export function Ingredients({ recipe }: { recipe: Recipe }) {
  const { t, lang } = useT()
  const of = (...roles: Ingredient['role'][]) => recipe.ingredients.filter((line) => roles.includes(line.role))
  const groups: [string, Ingredient[]][] = [
    [t.dish.main, of('main', 'coating')],
    [t.dish.seasoning, of('seasoning', 'liquid')],
    [t.dish.tool, of('tool')],
  ]
  return (
    <section aria-labelledby="ingredients-title" className="rounded-card bg-card p-6 elev-card md:p-8">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="ingredients-title" className="text-[22px] font-extrabold tracking-tight">{t.dish.ingredients}</h2>
        {recipe.servings && <p className="text-[15px] text-ink-2">{t.dish.people(recipe.servings)}</p>}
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
