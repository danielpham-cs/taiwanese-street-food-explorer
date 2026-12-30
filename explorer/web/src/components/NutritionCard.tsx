// Estimated calories, protein, fat and carbohydrate, per serving and for the whole recipe, and how they were worked out.
import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import type { Nutrients, Recipe } from '../api'
import { useT } from '../i18n'
import { Star } from './Ornament'
import { Segmented } from './Segmented'

const ENERGY = { protein: 4, fat: 9, carbs: 4 }
const MACROS = ['protein', 'fat', 'carbs'] as const
const colour = { protein: 'var(--color-protein)', fat: 'var(--color-fat)', carbs: 'var(--color-carbs)' }

/** Calories in the middle, the share from protein, fat and carbohydrate around it. */
function Ring({ nutrients }: { nutrients: Nutrients }) {
  const { t, list } = useT()
  const energy = MACROS.map((key) => nutrients[key] * ENERGY[key])
  const sum = energy.reduce((a, b) => a + b, 0) || 1
  const r = 62
  const length = 2 * Math.PI * r
  const gap = 5
  let start = 0
  return (
    <div className="relative size-[156px] shrink-0">
      <svg
        viewBox="0 0 156 156"
        className="size-full -rotate-90"
        role="img"
        aria-label={`${t.dish.energyFrom} ${list(MACROS.map((key, i) => `${t.dish.nutrients[key]} ${t.pct(energy[i] / sum)}`))}`}
      >
        <circle cx="78" cy="78" r={r} fill="none" stroke="var(--color-fill)" strokeWidth="13" />
        {MACROS.map((key, i) => {
          const part = (energy[i] / sum) * length
          const dash = Math.max(part - gap, 0.01)
          const offset = -(start + gap / 2)
          start += part
          if (part < gap) return null
          return (
            <circle
              key={key} cx="78" cy="78" r={r} fill="none" stroke={colour[key]} strokeWidth="13"
              strokeDasharray={`${dash} ${length - dash}`} strokeDashoffset={offset}
              className="transition-[stroke-dasharray,stroke-dashoffset] duration-500 ease-[var(--ease-soft)]"
            />
          )
        })}
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center">
        <span className="text-[34px] font-extrabold leading-none tracking-tight tabular">{nutrients.kcal}</span>
        <span className="mt-1 text-[13px] text-ink-2">kcal</span>
      </div>
    </div>
  )
}

export function NutritionCard({ recipe }: { recipe: Recipe }) {
  const { t, lang } = useT()
  const [view, setView] = useState<'serving' | 'all'>('serving')
  const own = recipe.serving.source === 'recipe'
  const sold = recipe.nutrition.dish_serving
  const whole = own && view === 'all'
  const added = own && !whole ? recipe.nutrition.added : []
  const shown: Nutrients = whole
    ? recipe.nutrition.recipe_total
    : recipe.serving
  const energy = MACROS.map((key) => shown[key] * ENERGY[key])
  const sum = energy.reduce((a, b) => a + b, 0) || 1

  return (
    <section id="nutrition" aria-labelledby="nutrition-title" className="scroll-mt-24 rounded-card bg-card p-6 elev-card">
      <div className="flex min-h-9 items-center justify-between gap-3">
        <h2 id="nutrition-title" className="flex items-center gap-2 text-[22px] font-extrabold tracking-tight"><Star />{t.dish.nutrition}</h2>
        {own && (
          <Segmented value={view} onChange={setView} options={[['serving', t.dish.ofServing], ['all', t.dish.ofAll]]} />
        )}
      </div>

      <div className="mt-5 flex items-center gap-6">
        <Ring nutrients={shown} />
        <dl className="min-w-0 flex-1 space-y-3.5">
          {MACROS.map((key, i) => (
            <div key={key} className="flex items-start gap-2.5">
              <span className="mt-[5px] h-7 w-1 shrink-0 rounded-full" style={{ background: colour[key] }} />
              <div className="min-w-0">
                <dt className="truncate text-[13px] text-ink-2">{t.dish.nutrients[key]}</dt>
                <dd className="text-[17px] font-bold leading-tight tabular">
                  {shown[key]} g <span className="text-[13px] font-medium text-ink-2">{t.pct(energy[i] / sum)}</span>
                </dd>
              </div>
            </div>
          ))}
        </dl>
      </div>

      <p className="mt-5 text-[13px] leading-relaxed text-ink-2">
        {own
          ? t.dish.basisRecipe
          : recipe.serving.recipe_kcal != null ? t.dish.basisImplausible(recipe.serving.recipe_kcal) : t.dish.basisDish}
        {lang === 'zh' ? '。' : '. '}
        {!own && `${t.dish.servingOf(sold.grams)}${lang === 'zh' ? '。' : '.'}`}
        {added.map((item) => `${t.dish.withStaple(lang === 'en' ? item.name.toLowerCase() : item.tfda, item.grams)}${lang === 'zh' ? '。' : '.'}`)}
      </p>

      <details className="group mt-4 border-t border-line pt-4">
        <summary className="flex cursor-pointer list-none items-center justify-between text-[14px] font-semibold [&::-webkit-details-marker]:hidden">
          {t.dish.how}
          <ChevronDown size={17} className="text-ink-2 transition group-open:rotate-180" />
        </summary>
        <p className="mt-3 text-[13px] leading-relaxed text-ink-2">
          {own ? t.dish.howBody(Math.round(recipe.nutrition.coverage * 100)) : t.dish.howDish}
        </p>
        <ul className="mt-3 divide-y divide-line text-[13px]">
          {added.map((item) => (
            <li key={item.tfda} className="flex items-baseline justify-between gap-4 py-2">
              <span className="min-w-0">
                {lang === 'en' ? item.name : item.tfda}
                <span className="block text-[12px] text-ink-2">{t.dish.addedPerServing(item.grams)}</span>
              </span>
              <span className="shrink-0 text-right tabular">{item.kcal} kcal</span>
            </li>
          ))}
          {own
            ? recipe.ingredients.filter((line) => line.role !== 'tool').map((line, i) => {
                const item = line.nutrition
                const counted = item?.kcal != null && item.note?.kind !== 'no_amount'
                const share = item?.note?.share
                return (
                  <li key={i} className="flex items-baseline justify-between gap-4 py-2">
                    <span className="min-w-0">
                      {lang === 'en' ? line.en : line.label}
                      <span className="block text-[12px] text-ink-2">
                        {counted && item?.tfda ? t.dish.countedAs(item.tfda) : t.dish.notCounted}
                        {counted && share != null && `${t.listSep}${t.dish.partly(Math.round(share * 100))}`}
                      </span>
                    </span>
                    <span className="shrink-0 text-right tabular">{counted ? `${item!.kcal} kcal` : '–'}</span>
                  </li>
                )
              })
            : sold.items.map((item) => (
                <li key={item.tfda} className="flex items-baseline justify-between gap-4 py-2">
                  <span>{lang === 'en' ? item.name : item.tfda} <span className="text-ink-2 tabular">{item.grams} g</span></span>
                  <span className="shrink-0 tabular">{item.kcal} kcal</span>
                </li>
              ))}
        </ul>
      </details>
    </section>
  )
}
