// Conditions, in one row of pills. What the system read from the sentence shows up here as pills too, so there
// is one idea to learn: a pill is a condition, × removes it.
import * as Popover from '@radix-ui/react-popover'
import { Check, ChevronDown, Fish, Leaf, Plus, RotateCcw, Sparkles, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { Chip } from '../api'
import { useT } from '../i18n'
import { cn } from '../lib/cn'
import { chipLabel } from '../lib/reasons'
import type { Filters, SearchState } from '../lib/search-state'

// which chip read from the sentence a form filter replaces
const chipFor: Partial<Record<keyof Filters, Chip['type']>> = {
  time: 'max_minutes', people: 'people', kcal: 'max_kcal', seafood: 'seafood', diet: 'diet', noPungent: 'no_pungent',
}

const pillBase = 'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full pl-3.5 text-[13px] font-semibold transition'

function Pill({ kind, children, onRemove, removeLabel, byClaude }: {
  kind: 'filter' | 'boost' | 'off'
  children: ReactNode
  onRemove: () => void
  removeLabel: string
  /** the words saying so, when Claude read this from the sentence */
  byClaude?: string
}) {
  return (
    <span
      className={cn(
        pillBase,
        'pr-1',
        kind === 'filter' && 'bg-ink text-on-ink',
        kind === 'boost' && 'bg-card text-ink ring-1 ring-line',
        kind === 'off' && 'border border-dashed border-ink-3/50 text-ink-3 line-through decoration-ink-3/60',
      )}
    >
      {kind === 'boost' && <Check size={14} strokeWidth={2.8} className="text-accent" aria-hidden="true" />}
      {byClaude && (
        <span title={byClaude} className="inline-flex">
          <Sparkles size={13} aria-hidden="true" />
          <span className="sr-only">{byClaude}</span>
        </span>
      )}
      {children}
      <button
        type="button"
        onClick={onRemove}
        aria-label={removeLabel}
        className={cn('grid size-7 place-items-center rounded-full transition', kind === 'filter' ? 'hover:bg-white/15' : 'hover:bg-fill')}
      >
        {kind === 'off' ? <RotateCcw size={13} /> : <X size={14} strokeWidth={2.6} />}
      </button>
    </span>
  )
}

function AddFilter({ label, children }: { label: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button type="button" className={cn(pillBase, 'pr-3 text-ink-2 ring-1 ring-line hover:bg-card hover:text-ink')}>
          {label}
          <ChevronDown size={14} />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="start" sideOffset={8} collisionPadding={16} className="pop z-50 rounded-2xl bg-card p-2 text-ink elev-lift">
          {children(() => setOpen(false))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

function Options({ values, label, onPick }: { values: number[]; label: (v: number) => string; onPick: (v: number) => void }) {
  return (
    <div className="flex flex-col">
      {values.map((value) => (
        <button
          key={value}
          type="button"
          onClick={() => onPick(value)}
          className="rounded-xl px-3.5 py-2.5 text-left text-[14px] font-medium transition hover:bg-fill"
        >
          {label(value)}
        </button>
      ))}
    </div>
  )
}

function ExcludeForm({ onAdd }: { onAdd: (word: string) => void }) {
  const { t } = useT()
  const [word, setWord] = useState('')
  return (
    <div className="w-64 p-1.5">
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (word.trim()) onAdd(word.trim())
        }}
        className="flex gap-1.5"
      >
        <input
          value={word}
          onChange={(event) => setWord(event.target.value)}
          placeholder={t.filters.excludePlaceholder}
          list="ingredient-names"
          autoFocus
          className="h-10 min-w-0 flex-1 rounded-xl bg-fill px-3 text-[14px] outline-none placeholder:text-ink-3 focus:ring-2 focus:ring-ink/10"
        />
        <button type="submit" className="h-10 rounded-xl bg-ink px-3.5 text-[13px] font-semibold text-on-ink">
          {t.filters.add}
        </button>
      </form>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {t.filters.quickExclude.map((w) => (
          <button
            key={w}
            type="button"
            onClick={() => onAdd(w)}
            className="rounded-full bg-fill px-3 py-1.5 text-[13px] font-medium transition hover:bg-fill-2"
          >
            {w}
          </button>
        ))}
      </div>
    </div>
  )
}

export function FilterBar({ state, chips, onChange }: { state: SearchState; chips: Chip[]; onChange: (next: SearchState) => void }) {
  const words = useT()
  const { t } = words
  const f = state.filters
  const off = new Set(state.off)
  const liveChip = (type: Chip['type']) => chips.find((c) => c.type === type && !off.has(c.key))

  const setFilter = (change: Filters) => {
    const replaced = (Object.keys(change) as (keyof Filters)[])
      .map((key) => chipFor[key] && liveChip(chipFor[key]!))
      .filter((chip): chip is Chip => Boolean(chip))
      .map((chip) => chip.key)
    onChange({ ...state, filters: { ...f, ...change }, off: [...state.off, ...replaced] })
  }
  const dropFilter = (key: keyof Filters, word?: string) => {
    const next = { ...f }
    if (word && (key === 'no' || key === 'has')) {
      next[key] = (next[key] ?? []).filter((w) => w !== word)
      if (!next[key]?.length) delete next[key]
    } else {
      delete next[key]
    }
    onChange({ ...state, filters: next })
  }
  const toggleChip = (key: string) =>
    onChange({ ...state, off: off.has(key) ? state.off.filter((k) => k !== key) : [...state.off, key] })

  const pills: ReactNode[] = []
  for (const chip of chips) {
    pills.push(
      <Pill
        key={chip.key}
        kind={off.has(chip.key) ? 'off' : chip.kind}
        onRemove={() => toggleChip(chip.key)}
        removeLabel={off.has(chip.key) ? t.filters.restore : t.filters.remove}
        byClaude={chip.type === 'exclude' && chip.by === 'claude' ? t.filters.byClaude : undefined}
      >
        {chipLabel(chip, words)}
      </Pill>,
    )
  }
  if (f.time) pills.push(<Pill key="f-time" kind="filter" onRemove={() => dropFilter('time')} removeLabel={t.filters.remove}>{t.filters.timeOption(f.time)}</Pill>)
  if (f.people) pills.push(<Pill key="f-people" kind="filter" onRemove={() => dropFilter('people')} removeLabel={t.filters.remove}>{t.filters.peopleOption(f.people)}</Pill>)
  if (f.kcal) pills.push(<Pill key="f-kcal" kind="filter" onRemove={() => dropFilter('kcal')} removeLabel={t.filters.remove}>{t.filters.kcalOption(f.kcal)}</Pill>)
  if (f.seafood) pills.push(<Pill key="f-seafood" kind="filter" onRemove={() => dropFilter('seafood')} removeLabel={t.filters.remove}>{t.chip.seafood()}</Pill>)
  if (f.diet) pills.push(<Pill key="f-diet" kind="filter" onRemove={() => dropFilter('diet')} removeLabel={t.filters.remove}>{t.chip.diet(f.diet)}</Pill>)
  if (f.noPungent) pills.push(<Pill key="f-pungent" kind="filter" onRemove={() => dropFilter('noPungent')} removeLabel={t.filters.remove}>{t.chip.no_pungent()}</Pill>)
  for (const word of f.no ?? []) pills.push(<Pill key={`f-no-${word}`} kind="filter" onRemove={() => dropFilter('no', word)} removeLabel={t.filters.remove}>{t.chip.exclude(word)}</Pill>)
  for (const word of f.has ?? []) pills.push(<Pill key={`f-has-${word}`} kind="filter" onRemove={() => dropFilter('has', word)} removeLabel={t.filters.remove}>{t.chip.include(word)}</Pill>)

  const covered = (key: keyof Filters) => Boolean(f[key] || (chipFor[key] && liveChip(chipFor[key]!)))

  return (
    <div className="no-scrollbar -mx-5 flex items-center gap-2 overflow-x-auto px-5 py-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
      {pills}
      {!covered('time') && (
        <AddFilter label={t.filters.time}>
          {(close) => <Options values={[15, 30, 60, 120]} label={t.filters.timeOption} onPick={(v) => { setFilter({ time: v }); close() }} />}
        </AddFilter>
      )}
      {!covered('people') && (
        <AddFilter label={t.filters.people}>
          {(close) => <Options values={[1, 2, 3, 4, 6]} label={t.filters.peopleOption} onPick={(v) => { setFilter({ people: v }); close() }} />}
        </AddFilter>
      )}
      {!covered('kcal') && (
        <AddFilter label={t.filters.kcal}>
          {(close) => <Options values={[300, 450, 600, 800]} label={t.filters.kcalOption} onPick={(v) => { setFilter({ kcal: v }); close() }} />}
        </AddFilter>
      )}
      {!covered('seafood') && (
        <button
          type="button"
          onClick={() => setFilter({ seafood: true })}
          className={cn(pillBase, 'pr-3.5 text-ink-2 ring-1 ring-line hover:bg-card hover:text-ink')}
        >
          <Fish size={14} />
          {t.filters.seafood}
        </button>
      )}
      {!covered('diet') && (
        <AddFilter label={t.filters.diet}>
          {(close) => (
            <div className="flex flex-col">
              {(['vegetarian', 'vegan', 'pungentFree'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => {
                    setFilter(option === 'pungentFree' ? { diet: 'vegetarian', noPungent: true } : { diet: option })
                    close()
                  }}
                  className="flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-left text-[14px] font-medium transition hover:bg-fill"
                >
                  <Leaf size={14} className="text-ink-3" />
                  {t.filters.dietOptions[option]}
                </button>
              ))}
            </div>
          )}
        </AddFilter>
      )}
      <AddFilter label={t.filters.exclude}>
        {(close) => (
          <ExcludeForm
            onAdd={(word) => {
              if (!(f.no ?? []).includes(word)) setFilter({ no: [...(f.no ?? []), word] })
              close()
            }}
          />
        )}
      </AddFilter>
      {(pills.length > 0) && (
        <button
          type="button"
          onClick={() => onChange({ ...state, filters: {}, off: chips.map((c) => c.key) })}
          className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full px-3 text-[13px] font-semibold text-ink-3 transition hover:text-ink"
        >
          <Plus size={14} className="rotate-45" />
          {t.filters.clearAll}
        </button>
      )}
    </div>
  )
}
