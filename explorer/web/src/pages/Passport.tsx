// 小吃護照: every dish on the site as a page of a passport, stamped in seal red once it has been eaten (logged in
// the diary) or cooked (finished in cook mode). A category whose every dish is stamped earns its badge.
import { useQuery } from '@tanstack/react-query'
import type { CSSProperties } from 'react'
import { Link } from 'react-router'
import { api, type DishCard } from '../api'
import { Booklet } from '../components/art'
import { Ornament, starPath } from '../components/Ornament'
import { Photo } from '../components/Photo'
import { useT } from '../i18n'
import { cn } from '../lib/cn'
import { useMe, usePassport } from '../lib/me'
import { useTitle } from '../lib/title'

/** A round seal with the dish's name, tilted a little differently each time (from the name, so it stays put). */
function Seal({ text, kind, date }: { text: string; kind: string; date: string }) {
  const tilt = ([...text].reduce((a, c) => a + c.charCodeAt(0), 0) % 17) - 8
  return (
    <span className="seal-mark absolute inset-0 grid place-items-center" style={{ '--tilt': `${tilt}deg` } as CSSProperties}>
      <span className="grid size-[86%] place-items-center rounded-full border-[2.5px] border-accent-ink text-center text-accent-ink" style={{ boxShadow: 'inset 0 0 0 3px var(--color-card), inset 0 0 0 4.5px var(--color-accent-ink)' }}>
        <span className="px-2">
          <span className="block font-display text-[11px] tracking-[0.2em]">{kind}</span>
          <span className="mt-0.5 block font-display text-[16px] leading-tight">{text}</span>
          <span className="mt-1 block text-[10px] font-semibold tabular">{date}</span>
        </span>
      </span>
    </span>
  )
}

function Slot({ dish, ate, cooked }: { dish: DishCard; ate?: number; cooked?: number }) {
  const { t, name, lang } = useT()
  const when = (ate ?? cooked)!
  const date = when ? new Date(when * 1000).toLocaleDateString(lang === 'en' ? 'en' : 'zh-TW', { year: 'numeric', month: 'numeric', day: 'numeric' }) : ''
  return (
    <Link to={`/dish/${dish.id}`} className="group block min-w-0">
      <span className={cn('relative block aspect-square overflow-hidden rounded-full', when ? 'bg-card' : 'hatch ring-1 ring-ink/30')}>
        {when ? (
          <>
            <span className="absolute inset-[18%] overflow-hidden rounded-full opacity-25 grayscale"><Photo src={dish.photo} sizes="96px" /></span>
            <Seal text={name(dish)} kind={cooked ? t.passport.cooked : t.passport.ate} date={date} />
          </>
        ) : (
          <span className="absolute inset-[10%] grid place-items-center rounded-full border border-dashed border-ink/40 bg-canvas/80 text-center">
            <span className="px-2 text-[13px] font-semibold leading-tight text-ink-3">{name(dish)}</span>
          </span>
        )}
      </span>
      {ate && cooked && <span className="mt-1 block text-center text-[11px] font-semibold text-accent-ink">{t.passport.ate} · {t.passport.cooked}</span>}
    </Link>
  )
}

function Badge({ label, done }: { label: string; done: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold', done ? 'seal' : 'border border-dashed border-ink/35 text-ink-3')}>
      <svg viewBox="0 0 12 12" className={cn('size-3', done ? 'fill-accent' : 'fill-ink-3')} aria-hidden="true"><path d={starPath(6, 6, 6)} /></svg>
      {label}
    </span>
  )
}

export function PassportPage() {
  const { t } = useT()
  useTitle(t.passport.title)
  const me = useMe()
  const loggedIn = Boolean(me.data?.user)
  const passport = usePassport(loggedIn)
  const meta = useQuery({ queryKey: ['meta'], queryFn: api.meta, staleTime: Infinity })
  const stamps = passport.data?.stamps ?? {}
  const dishes = meta.data?.dishes ?? []
  const counts = new Map<string, number>()
  for (const d of dishes) counts.set(d.category, (counts.get(d.category) ?? 0) + 1)
  const categories = [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)!)
  const count = Object.keys(stamps).length

  return (
    <div className="mx-auto max-w-6xl px-5 pt-8 md:px-8 md:pt-12">
      <div className="flex flex-wrap items-center gap-6">
        <Booklet className="w-[120px] shrink-0" />
        <div className="min-w-0 flex-1">
          <h1 className="text-[34px] leading-tight md:text-[44px]">{t.passport.title}</h1>
          <Ornament className="mt-3" />
          <p className="mt-2.5 max-w-2xl text-[15px] leading-relaxed text-ink-2">{t.passport.sub}</p>
        </div>
        {loggedIn && <p className="stamp text-[22px]">{t.passport.progress(count, dishes.length || 74)}</p>}
      </div>

      {me.data && !loggedIn && (
        <Link to="/me" className="mt-8 inline-flex h-12 items-center rounded-full bg-ink px-6 text-[15px] font-semibold text-on-ink">{t.passport.loginTitle}</Link>
      )}

      {loggedIn && (
        <>
          <div className="mt-6 flex flex-wrap gap-2">
            {categories.map((c) => (
              <Badge key={c} label={t.passport.badge(t.categories[c] ?? c)} done={dishes.filter((d) => d.category === c).every((d) => stamps[d.id])} />
            ))}
          </div>
          {categories.map((c) => {
            const list = dishes.filter((d) => d.category === c)
            const got = list.filter((d) => stamps[d.id]).length
            return (
              <section key={c} className="mt-10">
                <h2 className="flex items-baseline gap-3 text-[22px]">
                  {t.categories[c] ?? c}
                  <span className="font-sans text-[14px] font-semibold text-ink-3 tabular">{t.passport.progress(got, list.length)}</span>
                </h2>
                <div className="rule-dots mt-3" />
                <ul className="mt-5 grid grid-cols-3 gap-4 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
                  {list.map((dish) => (
                    <li key={dish.id}><Slot dish={dish} ate={stamps[dish.id]?.ate} cooked={stamps[dish.id]?.cooked} /></li>
                  ))}
                </ul>
              </section>
            )
          })}
        </>
      )}
    </div>
  )
}
