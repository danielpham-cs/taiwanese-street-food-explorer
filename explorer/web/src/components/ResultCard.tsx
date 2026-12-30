import * as Popover from '@radix-ui/react-popover'
import { Check, Clock, Flame, Image as ImageIcon, Info, Leaf, ListChecks, Quote, Type } from 'lucide-react'
import type { CSSProperties } from 'react'
import { Link } from 'react-router'
import type { Reason, Result, Signal, SignalName } from '../api'
import { useT } from '../i18n'
import { cn } from '../lib/cn'
import { reasonText, shortReason } from '../lib/reasons'
import { Photo } from './Photo'

const signalOrder: SignalName[] = ['text→photo', 'text→recipe', 'photo→photo', 'photo→recipe']

function SignalBars({ signals }: { signals: Partial<Record<SignalName, Signal>> }) {
  const { t } = useT()
  const rows = signalOrder.filter((name) => signals[name])
  if (!rows.length) return null
  return (
    <div className="space-y-1.5">
      {rows.map((name) => {
        const s = signals[name]!
        return (
          <div key={name} className="grid grid-cols-[76px_1fr_36px] items-center gap-2 text-[11px] text-ink-2">
            <span>{t.why.signal[name]}</span>
            <span className="h-1.5 overflow-hidden rounded-full bg-fill">
              <span className="block h-full rounded-full bg-ink" style={{ width: `${Math.round(s.percentile * 100)}%` }} />
            </span>
            <span className="text-right font-semibold tabular text-ink">{s.cosine.toFixed(2)}</span>
          </div>
        )
      })}
    </div>
  )
}

function ReasonIcon({ reason }: { reason: Reason }) {
  const props = { size: 15, className: 'mt-[2px] shrink-0 text-accent', strokeWidth: 2.4 }
  if (reason.kind === 'ingredient') return <Check {...props} />
  if (reason.kind === 'condition') return <ListChecks {...props} />
  if (reason.kind === 'taste') return <Quote {...props} />
  return reason.signal.endsWith('photo') ? <ImageIcon {...props} /> : <Type {...props} />
}

export function WhyPopover({ result, className }: { result: Result; className?: string }) {
  const words = useT()
  const { t } = words
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button type="button" aria-label={t.why.button} title={t.why.button} className={className}>
          <Info size={16} strokeWidth={2.4} />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="end"
          sideOffset={8}
          collisionPadding={16}
          className="pop z-50 w-[300px] rounded-2xl bg-card p-4 text-ink elev-lift"
        >
          <p className="text-[15px] font-bold">{t.why.title}</p>
          <ul className="mt-3 space-y-2.5">
            {result.reasons.map((reason, i) => (
              <li key={i} className="flex gap-2.5 text-[13px] leading-snug">
                <ReasonIcon reason={reason} />
                <span>
                  {reasonText(reason, words)}
                  {reason.kind === 'taste' && reason.tags.map((tag) => (
                    <a key={tag.tag} href={tag.url} target="_blank" rel="noreferrer" className="mt-1 block text-[12px] text-ink-2 underline-offset-2 hover:text-ink hover:underline">
                      「{tag.quote}」{t.paren(words.name(tag.source))}
                    </a>
                  ))}
                </span>
              </li>
            ))}
          </ul>
          {Object.keys(result.signals).length > 0 && (
            <div className="mt-4 border-t border-line pt-3">
              <p className="mb-2 text-[11px] font-semibold text-ink-3">{t.why.scoreTitle}</p>
              <SignalBars signals={result.signals} />
            </div>
          )}
          <Popover.Arrow className="fill-card" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** One result. Phones get a compact row (photo left), wider screens a photo card. */
export function ResultCard({ result, grouped, index }: { result: Result; grouped: boolean; index: number }) {
  const words = useT()
  const { t, lang } = words
  const title = grouped ? (lang === 'en' ? result.dish_en : result.dish_zh) : (lang === 'en' ? result.dish_en : result.title)
  const subtitle = grouped
    ? (lang === 'en' ? result.dish_zh : result.dish_en)
    : (lang === 'en' ? result.title : `${result.dish_zh} · ${t.categories[result.category] ?? ''}`)
  const reason = shortReason(result, words)

  return (
    <article
      style={{ '--i': Math.min(index, 12) } as CSSProperties}
      className="rise group relative min-w-0 rounded-card bg-card p-2 elev-card transition-[box-shadow,translate] duration-300 hover:-translate-y-0.5 hover:elev-lift"
    >
      <Link to={`/dish/${result.dish}?r=${result.id}`} className="flex gap-3.5 rounded-[22px] sm:block">
        <div className="framed relative size-[104px] shrink-0 overflow-hidden rounded-[18px] bg-fill sm:aspect-[4/3] sm:size-auto sm:w-full sm:rounded-tile">
          <Photo
            src={result.photo}
            alt={title}
            className="transition-transform duration-700 ease-[var(--ease-soft)] group-hover:scale-[1.04]"
          />
        </div>
        <div className="min-w-0 flex-1 py-1.5 pr-8 sm:px-2.5 sm:pb-2.5 sm:pr-2.5 sm:pt-3.5">
          <h3 className="truncate text-[17px] font-bold leading-tight tracking-tight">{title}</h3>
          <p className="mt-1 truncate text-[13px] text-ink-2">{subtitle}</p>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-2 tabular">
            <span className="inline-flex items-center gap-1">
              <Clock size={14} aria-hidden="true" />
              {t.results.minutes(result.minutes)}
            </span>
            <span className="inline-flex items-center gap-1">
              <Flame size={14} aria-hidden="true" />
              {t.results.kcal(result.serving.kcal)}
            </span>
            {result.diet && (
              <span className="inline-flex items-center gap-1">
                <Leaf size={14} aria-hidden="true" />
                {t.diets[result.diet]}
                {result.caution.length > 0 && (
                  <span className="text-ink-3" title={result.caution.map((c) => t.cautionName(c.name[lang], t.cautions[c.why])).join('\n')}>
                    · {t.results.dietCheck}
                  </span>
                )}
              </span>
            )}
            {grouped && result.dish_recipes > 1 && (
              <span className="hidden sm:ml-auto sm:inline">{t.results.recipesN(result.dish_recipes)}</span>
            )}
          </div>
          {reason && (
            <p className="mt-2.5 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
              <Check size={15} strokeWidth={2.8} className="shrink-0 text-accent" aria-hidden="true" />
              <span className="truncate">{reason}</span>
            </p>
          )}
        </div>
      </Link>
      <WhyPopover
        result={result}
        className={cn(
          'absolute right-3 top-3 grid size-8 place-items-center rounded-full text-ink-3 transition hover:bg-fill hover:text-ink',
          'sm:right-4 sm:top-4 sm:bg-black/40 sm:text-white sm:backdrop-blur-md sm:hover:bg-black/60 sm:hover:text-white',
        )}
      />
    </article>
  )
}

export function ResultSkeleton() {
  return (
    <div className="flex gap-3.5 rounded-card bg-card p-2 elev-card sm:block">
      <div className="skeleton size-[104px] shrink-0 rounded-[18px] sm:aspect-[4/3] sm:size-auto sm:w-full sm:rounded-tile" />
      <div className="flex-1 space-y-2.5 py-2 sm:px-2.5 sm:py-4">
        <div className="skeleton h-4 w-2/3 rounded-full" />
        <div className="skeleton h-3 w-1/3 rounded-full" />
        <div className="skeleton h-3 w-1/2 rounded-full" />
      </div>
    </div>
  )
}
