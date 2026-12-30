// Ingredients at hand → dishes to make (bonus 3). Results update as ingredients are added.
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Check, Plus, Refrigerator, X } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { api, type FridgeResult, type Name } from '../api'
import { Ornament, Star } from '../components/Ornament'
import { Photo } from '../components/Photo'
import { ResultSkeleton } from '../components/ResultCard'
import { useT } from '../i18n'
import { cn } from '../lib/cn'
import { fridgeHref, picks, readHave, suggest } from '../lib/fridge'
import { useTitle } from '../lib/title'

function AddBox({ names, have, onAdd }: { names: Name[]; have: string[]; onAdd: (zh: string) => void }) {
  const { t, name, other } = useT()
  const [typed, setTyped] = useState('')
  const [at, setAt] = useState(0)
  const options = suggest(typed, names, have)
  const add = (word: string) => {
    onAdd(word)
    setTyped('')
    setAt(0)
  }
  return (
    <form
      className="relative"
      onSubmit={(event) => {
        event.preventDefault()
        const chosen = options[at]?.zh ?? typed.trim()
        if (chosen) add(chosen)
      }}
    >
      <div className="flex items-center rounded-full bg-fill pl-4 pr-1.5 ring-1 ring-transparent transition focus-within:ring-ink/15">
        <input
          value={typed}
          onChange={(event) => { setTyped(event.target.value); setAt(0) }}
          onKeyDown={(event) => {
            if (!options.length || event.nativeEvent.isComposing) return
            if (event.key === 'ArrowDown') { event.preventDefault(); setAt((at + 1) % options.length) }
            if (event.key === 'ArrowUp') { event.preventDefault(); setAt((at + options.length - 1) % options.length) }
            if (event.key === 'Escape') setTyped('')
          }}
          placeholder={t.fridge.placeholder}
          aria-label={t.fridge.placeholder}
          role="combobox"
          aria-expanded={options.length > 0}
          aria-controls="fridge-options"
          aria-activedescendant={options.length ? `fridge-option-${at}` : undefined}
          autoComplete="off"
          className="h-12 min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-ink-3"
        />
        <button type="submit" aria-label={t.fridge.add} disabled={!typed.trim()} className="grid size-9 place-items-center rounded-full bg-ink text-on-ink transition disabled:opacity-25">
          <Plus size={18} strokeWidth={2.6} />
        </button>
      </div>
      {options.length > 0 && (
        <ul id="fridge-options" role="listbox" className="absolute inset-x-0 top-full z-20 mt-2 rounded-2xl bg-card p-1.5 elev-lift">
          {options.map((option, i) => (
            <li key={option.zh} id={`fridge-option-${i}`} role="option" aria-selected={i === at}>
              <button
                type="button"
                tabIndex={-1}
                onPointerEnter={() => setAt(i)}
                onClick={() => add(option.zh)}
                className={cn('flex w-full items-baseline gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-[15px] font-medium', i === at && 'bg-fill')}
              >
                {name(option)}
                <span className="truncate text-[13px] font-normal text-ink-2">{other(option)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </form>
  )
}

function FridgeCard({ result }: { result: FridgeResult }) {
  const { t, name, list, lang } = useT()
  const total = result.have.length + result.missing.length
  return (
    <Link
      to={`/dish/${result.dish}?r=${result.id}`}
      className="group flex gap-4 rounded-card bg-card p-2 elev-card transition-shadow duration-300 hover:elev-lift"
    >
      <span className="framed block size-[112px] shrink-0 overflow-hidden rounded-tile bg-fill sm:size-[128px]">
        <Photo src={result.photo} sizes="128px" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col py-2 pr-3">
        <span className="truncate text-[18px] font-bold leading-tight tracking-tight">{lang === 'en' ? result.dish_en : result.dish_zh}</span>
        <span className="mt-0.5 truncate text-[13px] text-ink-2">{lang === 'en' ? result.dish_zh : result.title !== result.dish_zh ? result.title : result.dish_en}</span>
        <span className="mt-2.5 flex gap-1" aria-hidden="true">
          {Array.from({ length: total }, (_, i) => (
            <span key={i} className={cn('h-1.5 max-w-8 flex-1 rounded-full', i < result.have.length ? 'bg-accent' : 'bg-fill-2')} />
          ))}
        </span>
        <span className="mt-2 flex items-start gap-1.5 text-[13px] leading-snug">
          <Check size={14} strokeWidth={3} className="mt-0.5 shrink-0 text-accent" />
          <span className="line-clamp-1">{list(result.have.map(name))}</span>
        </span>
        <span className="mt-0.5 line-clamp-2 pl-5 text-[13px] leading-snug text-ink-2">
          {result.missing.length > 0 && t.fridge.missing(list(result.missing.map(name)))}
        </span>
      </span>
    </Link>
  )
}

export function FridgePage() {
  const { t, name } = useT()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  useTitle(t.fridge.title)
  const have = readHave(params)
  const set = (next: string[]) => navigate(fridgeHref(next), { replace: true, preventScrollReset: true })
  const toggle = (zh: string) => set(have.includes(zh) ? have.filter((h) => h !== zh) : [...have, zh])

  const meta = useQuery({ queryKey: ['meta'], queryFn: api.meta, staleTime: Infinity })
  const found = useQuery({
    queryKey: ['fridge', have],
    queryFn: () => api.fridge(have),
    enabled: have.length > 0,
    placeholderData: keepPreviousData,
  })

  const common = Object.values(picks).flat()
  const known = new Map([...(meta.data?.ingredients ?? []), ...common].map((n) => [n.zh, n]))
  const names = [...known.values()]
  const label = (zh: string) => name(known.get(zh) ?? { zh, en: zh })
  const results = have.length ? found.data?.results ?? [] : []
  const groups: [string, FridgeResult[]][] = [
    [t.fridge.ready, results.filter((r) => r.missing.length === 0)],
    [t.fridge.almost, results.filter((r) => r.missing.length === 1 || r.missing.length === 2)],
    [t.fridge.more, results.filter((r) => r.missing.length > 2).slice(0, 6)],
  ]

  return (
    <div className="mx-auto max-w-6xl px-5 pt-8 md:px-8 md:pt-12">
      <h1 className="text-[36px] font-extrabold leading-tight tracking-tight md:text-[48px]">{t.fridge.title}</h1>
      <Ornament className="mt-3" />
      <p className="mt-2.5 max-w-[46em] text-[16px] leading-relaxed text-ink-2">{t.fridge.sub}</p>

      <div className="mt-7 grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[380px_minmax(0,1fr)] lg:gap-8">
        <section className="rounded-card bg-card p-5 elev-card lg:sticky lg:top-[88px]">
          <AddBox names={names} have={have} onAdd={(zh) => !have.includes(zh) && set([...have, zh])} />

          {have.length > 0 && (
            <div className="mt-5">
              <div className="flex items-center justify-between">
                <h2 className="text-[14px] font-bold">{t.fridge.mine}</h2>
                <button type="button" onClick={() => set([])} className="text-[13px] font-semibold text-ink-2 hover:text-ink">{t.fridge.clear}</button>
              </div>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {have.map((zh) => (
                  <button
                    key={zh}
                    type="button"
                    onClick={() => toggle(zh)}
                    aria-label={t.fridge.remove(label(zh))}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-ink pl-3.5 pr-2.5 text-[14px] font-semibold text-on-ink transition hover:opacity-85"
                  >
                    {label(zh)}
                    <X size={14} strokeWidth={2.8} />
                  </button>
                ))}
              </div>
            </div>
          )}

          {(Object.keys(picks) as (keyof typeof picks)[]).map((group) => {
            const left = picks[group].filter((p) => !have.includes(p.zh))
            if (!left.length) return null
            return (
              <div key={group} className="mt-5">
                <h2 className="text-[13px] text-ink-2">{t.fridge.picks[group]}</h2>
                <div className="no-scrollbar -mx-5 mt-2 flex gap-1.5 overflow-x-auto px-5 lg:mx-0 lg:flex-wrap lg:px-0">
                  {left.map((pick) => (
                    <button key={pick.zh} type="button" onClick={() => toggle(pick.zh)} className="h-9 shrink-0 whitespace-nowrap rounded-full bg-fill px-3.5 text-[14px] font-medium transition hover:bg-fill-2 active:scale-95">
                      {name(pick)}
                    </button>
                  ))}
                </div>
              </div>
            )
          })}
        </section>

        <div className="min-w-0" aria-live="polite">
          {have.length === 0 && (
            <div className="grid place-items-center rounded-card border-2 border-dashed border-line px-6 py-16 text-center md:py-28">
              <Refrigerator size={40} strokeWidth={1.6} className="text-ink-3" />
              <p className="mt-4 text-[20px] font-extrabold tracking-tight">{t.fridge.emptyTitle}</p>
              <p className="mt-1 text-[15px] text-ink-2">{t.fridge.emptyBody}</p>
            </div>
          )}
          {have.length > 0 && found.isPending && <div className="grid gap-4"><ResultSkeleton /><ResultSkeleton /></div>}
          {have.length > 0 && found.error && <p className="py-16 text-center text-ink-2">{t.results.error(found.error.message)}</p>}
          {have.length > 0 && found.data && !results.length && (
            <div className="px-6 py-16 text-center">
              <p className="text-[20px] font-extrabold tracking-tight">{t.fridge.none}</p>
              <p className="mt-1 text-[15px] text-ink-2">{t.fridge.noneBody}</p>
            </div>
          )}
          {groups.filter(([, list]) => list.length).map(([title, list]) => (
            <section key={title} className="mb-9">
              <h2 className="mb-3.5 flex items-center gap-2 text-[22px] font-extrabold tracking-tight"><Star />{title} <span className="font-semibold text-ink-3 tabular">{list.length}</span></h2>
              <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-2">
                {list.map((result) => <FridgeCard key={result.id} result={result} />)}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}
