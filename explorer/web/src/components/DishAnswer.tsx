// Above the results of a text search that is clearly about one dish (lib/dish-answer.ts): the dish in short, with
// the median calories per serving and time of its recipes, how many there are, and the way to its page and to the
// map of where it's sold.
import { ArrowRight, MapPin } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { useT } from '../i18n'
import type { DishAnswer as Answer } from '../lib/dish-answer'
import { MapDialog } from './MapDialog'
import { Photo } from './Photo'

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col justify-between">
      <dt className="text-[12px] text-ink-2">{label}</dt>
      <dd className="mt-0.5 truncate text-[17px] font-extrabold leading-tight tracking-tight tabular md:text-[19px]">{value}</dd>
    </div>
  )
}

/** Phones: the photo beside the name, then the numbers and the buttons across the card. Wider: the numbers under
 *  the name, and from md the buttons on the right. */
export function DishAnswer({ answer }: { answer: Answer }) {
  const { t, name, other } = useT()
  const [mapOpen, setMapOpen] = useState(false)
  const { dish, why } = answer
  const href = `/dish/${dish.id}`
  return (
    <section
      aria-labelledby="answer-title"
      className="rise grid grid-cols-[104px_minmax(0,1fr)] content-center gap-x-4 gap-y-3 rounded-card bg-card p-3 elev-card sm:grid-cols-[192px_minmax(0,1fr)] md:grid-cols-[192px_minmax(0,1fr)_auto] md:gap-x-6 md:p-4 md:pr-6"
    >
      <Link to={href} tabIndex={-1} aria-hidden="true" className="block h-[104px] overflow-hidden rounded-tile bg-fill sm:row-span-2 sm:h-36">
        <Photo src={dish.photo} sizes="(min-width: 640px) 192px, 104px" />
      </Link>
      <div className="min-w-0 self-center sm:self-end">
        <p className="text-[13px] font-semibold text-ink-2">{why === 'named' ? t.answer.named : t.answer.lead}</p>
        <h2 id="answer-title" className="mt-0.5 line-clamp-2 text-[22px] font-extrabold leading-tight tracking-tight sm:truncate sm:text-[26px] md:text-[34px]">
          <Link to={href} className="decoration-2 underline-offset-4 hover:underline">{name(dish)}</Link>
        </h2>
        <p className="truncate text-[14px] text-ink-2">
          {other(dish)} · {t.categories[dish.category] ?? dish.category}
        </p>
      </div>
      <div className="col-span-2 min-w-0 px-1 sm:col-span-1 sm:col-start-2 sm:self-start sm:px-0">
        <dl className="grid grid-cols-3 gap-x-4 sm:flex sm:gap-x-8">
          <Fact label={t.answer.kcal} value={t.results.kcal(dish.kcal)} />
          <Fact label={t.dish.time} value={t.results.minutes(dish.minutes)} />
          <Fact label={t.answer.recipes} value={t.answer.recipesValue(dish.recipes)} />
        </dl>
        <p className="mt-1.5 text-[12px] text-ink-2">{t.answer.median(dish.recipes)}</p>
      </div>
      <div className="col-span-2 flex flex-wrap gap-2 md:col-span-1 md:col-start-3 md:row-span-2 md:row-start-1 md:flex-col md:flex-nowrap md:self-center">
        <Link
          to={href}
          className="inline-flex h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-ink px-5 text-[15px] font-semibold text-on-ink transition hover:opacity-90 md:flex-none"
        >
          {t.answer.open(dish.recipes)}
          <ArrowRight size={17} />
        </Link>
        <button
          type="button"
          onClick={() => setMapOpen(true)}
          aria-haspopup="dialog"
          className="inline-flex h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-fill px-5 text-[15px] font-semibold transition hover:bg-fill-2 md:flex-none"
        >
          <MapPin size={16} className="text-accent" />
          {t.dish.maps}
        </button>
      </div>
      <MapDialog dish={dish} open={mapOpen} onClose={() => setMapOpen(false)} />
    </section>
  )
}
