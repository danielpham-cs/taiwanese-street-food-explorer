// 小吃＋飲料: two of the site's drinks for this dish, the reason, and the energy of the two together
// (engine.pairing, from the dishes' own numbers and taste tags).
import { Plus } from 'lucide-react'
import { Link } from 'react-router'
import type { Pairing as Pair } from '../api'
import { useT } from '../i18n'
import { Ornament } from './Ornament'
import { Photo } from './Photo'

export function Pairing({ pairing }: { pairing: NonNullable<Pair> }) {
  const { t, name } = useT()
  return (
    <section aria-labelledby="pairing-title" className="mt-14 print:hidden md:mt-20">
      <h2 id="pairing-title" className="text-[24px] leading-tight md:text-[28px]">{t.pairing.title}</h2>
      <Ornament className="mt-2" />
      <p className="mt-1.5 text-[14px] text-ink-2">{t.pairing.reasons[pairing.reason]}</p>
      <ul className="mt-5 grid gap-4 sm:grid-cols-2">
        {pairing.drinks.map((drink) => (
          <li key={drink.dish}>
            <Link to={`/dish/${drink.dish}`} className="group flex items-center gap-4 rounded-card bg-card p-2.5 pr-5 elev-card transition-shadow hover:elev-lift">
              <span className="flex shrink-0 items-center">
                <span className="framed block size-16 overflow-hidden rounded-full bg-fill ring-2 ring-card"><Photo src={drink.photo} sizes="80px" /></span>
              </span>
              <Plus size={16} className="-mx-1 shrink-0 text-ink-3" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-display text-[20px] leading-tight">{name(drink)}</span>
                <span className="mt-1 block text-[13px] text-ink-2 tabular">{drink.serving.kcal} kcal · {t.pairing.total(drink.total_kcal)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[12px] text-ink-3">{t.pairing.note}</p>
    </section>
  )
}
