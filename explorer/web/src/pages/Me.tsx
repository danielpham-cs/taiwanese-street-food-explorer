// 營養日記: log in, say who you are, and see a day: what you need, what you ate, what is left, and dishes that
// would fill it. Meals come from the site's dishes, from a photo (MealPhoto), or typed in.
import { useQuery } from '@tanstack/react-query'
import { Camera, ChevronLeft, ChevronRight, LogOut, NotebookPen, Pencil, Plus, Search, Trash2, UtensilsCrossed } from 'lucide-react'
import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { api, type DishCard } from '../api'
import { Booklet, Bowl } from '../components/art'
import { MealPhoto, Portion } from '../components/MealPhoto'
import { Ornament, Star } from '../components/Ornament'
import { Photo } from '../components/Photo'
import { Sheet } from '../components/Sheet'
import { useT } from '../i18n'
import { cn } from '../lib/cn'
import {
  MACROS, MeError, shiftDay, today, useAccount, useDay, useMe, useMeals, usePassport,
  type Day, type Macro, type Profile, type Targets, type Totals,
} from '../lib/me'
import { useTitle } from '../lib/title'
import { toast } from '../lib/toast'

const field = 'h-11 w-full rounded-xl bg-canvas px-3.5 text-[15px] outline-none ring-1 ring-ink/30 transition placeholder:text-ink-3 focus:ring-2 focus:ring-ink'
const primary = 'inline-flex h-11 items-center justify-center gap-2 rounded-full bg-ink px-5 text-[15px] font-semibold text-on-ink transition hover:opacity-90 disabled:opacity-40'
const secondary = 'inline-flex h-11 items-center justify-center gap-2 rounded-full bg-card px-4 text-[14px] font-semibold ring-1 ring-ink/45 transition hover:bg-fill'

function useErrorText() {
  const { t } = useT()
  return (error: unknown) => (error instanceof MeError ? t.me.errors[error.code] ?? t.me.errors.failed : t.me.errors.failed)
}

// ------------------------------------------------------------------------------------------- logging in

function AuthCard() {
  const { t } = useT()
  const { login, register } = useAccount()
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const errorText = useErrorText()
  const action = mode === 'login' ? login : register
  const submit = (event: FormEvent) => {
    event.preventDefault()
    action.mutate({ username, password })
  }
  return (
    <div className="mx-auto grid max-w-4xl items-center gap-8 md:grid-cols-[1fr_400px]">
      <div className="hidden md:block">
        <Bowl className="mx-auto w-[300px]" />
        <p className="mx-auto mt-4 max-w-sm text-center text-[14px] leading-relaxed text-ink-2">{t.me.method}</p>
      </div>
      <form onSubmit={submit} className="rounded-card bg-card p-6 elev-card md:p-8">
        <div role="tablist" className="mb-6 grid grid-cols-2 rounded-full bg-fill p-1">
          {(['login', 'register'] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={mode === value}
              onClick={() => { setMode(value); action.reset() }}
              className={cn('h-10 rounded-full text-[14px] font-bold transition', mode === value ? 'bg-card elev-card' : 'text-ink-2')}
            >
              {value === 'login' ? t.me.login : t.me.register}
            </button>
          ))}
        </div>
        <label className="block text-[13px] font-semibold text-ink-2">
          {t.me.username}
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required className={cn(field, 'mt-1.5')} />
        </label>
        <label className="mt-4 block text-[13px] font-semibold text-ink-2">
          {t.me.password}
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            minLength={mode === 'register' ? 8 : undefined}
            required
            className={cn(field, 'mt-1.5')}
          />
          {mode === 'register' && <span className="mt-1 block text-[12px] font-normal text-ink-3">{t.me.passwordHint}</span>}
        </label>
        {action.error && <p role="alert" className="mt-4 rounded-xl bg-accent-soft px-3.5 py-2.5 text-[14px] text-accent-ink">{errorText(action.error)}</p>}
        <button type="submit" disabled={action.isPending} className={cn(primary, 'mt-6 w-full')}>
          {mode === 'login' ? t.me.login : t.me.register}
        </button>
        <p className="mt-4 text-[12px] leading-relaxed text-ink-3">{t.me.privacy}</p>
      </form>
    </div>
  )
}

// ------------------------------------------------------------------------------------------- the profile

const blank: Profile = { sex: 'female', age: 22, height: 160, weight: 55, activity: 'light', goal: 'keep' }

function ProfileForm({ initial, onDone }: { initial: Profile | null; onDone?: () => void }) {
  const { t } = useT()
  const { saveProfile } = useAccount()
  const errorText = useErrorText()
  const [form, setForm] = useState<Profile>(initial ?? blank)
  const set = <K extends keyof Profile>(key: K, value: Profile[K]) => setForm((f) => ({ ...f, [key]: value }))
  const number = (key: 'age' | 'height' | 'weight', unit: string, min: number, max: number, step = 1) => (
    <label className="block text-[13px] font-semibold text-ink-2">
      {t.me[key]}
      <span className="relative mt-1.5 block">
        <input
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          step={step}
          value={form[key]}
          onChange={(e) => set(key, Number(e.target.value))}
          required
          className={cn(field, 'pr-14 tabular')}
        />
        <span className="pointer-events-none absolute inset-y-0 right-3.5 grid place-items-center text-[13px] font-medium text-ink-3">{unit}</span>
      </span>
    </label>
  )
  const choice = <K extends 'sex' | 'goal'>(key: K, options: [Profile[K], string][]) => (
    <div className="flex gap-1.5">
      {options.map(([value, label]) => (
        <button
          key={value}
          type="button"
          aria-pressed={form[key] === value}
          onClick={() => set(key, value)}
          className={cn('h-10 flex-1 rounded-full px-3 text-[14px] font-semibold transition', form[key] === value ? 'seal' : 'bg-canvas ring-1 ring-ink/30 hover:ring-ink')}
        >
          {label}
        </button>
      ))}
    </div>
  )
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        saveProfile.mutate(form, { onSuccess: () => onDone?.() })
      }}
      className="space-y-5"
    >
      <div>
        <p className="mb-1.5 text-[13px] font-semibold text-ink-2">{t.me.sex}</p>
        {choice('sex', [['female', t.me.female], ['male', t.me.male]])}
      </div>
      <div className="grid grid-cols-3 gap-3">
        {number('age', t.me.years, 13, 100)}
        {number('height', t.me.cm, 120, 230, 0.5)}
        {number('weight', t.me.kg, 30, 250, 0.1)}
      </div>
      <label className="block text-[13px] font-semibold text-ink-2">
        {t.me.activity}
        <select value={form.activity} onChange={(e) => set('activity', e.target.value as Profile['activity'])} className={cn(field, 'mt-1.5')}>
          {(['sedentary', 'light', 'moderate', 'active', 'very'] as const).map((a) => <option key={a} value={a}>{t.me.activities[a]}</option>)}
        </select>
      </label>
      <div>
        <p className="mb-1.5 text-[13px] font-semibold text-ink-2">{t.me.goal}</p>
        {choice('goal', [['lose', t.me.goals.lose], ['keep', t.me.goals.keep], ['gain', t.me.goals.gain]])}
      </div>
      {saveProfile.error && <p role="alert" className="rounded-xl bg-accent-soft px-3.5 py-2.5 text-[14px] text-accent-ink">{errorText(saveProfile.error)}</p>}
      <button type="submit" disabled={saveProfile.isPending} className={cn(primary, 'w-full')}>{t.me.save}</button>
    </form>
  )
}

// ------------------------------------------------------------------------------------------- the day's numbers

/** Energy as a ring drawn in ink: a dotted track, the part eaten in seal red. */
function EnergyRing({ eaten, target }: { eaten: number; target: number }) {
  const r = 64
  const length = 2 * Math.PI * r
  const share = Math.min(eaten / Math.max(target, 1), 1)
  const over = eaten > target
  return (
    <div className="relative size-[168px] shrink-0">
      <svg viewBox="0 0 160 160" className="size-full -rotate-90" aria-hidden="true">
        <circle cx={80} cy={80} r={r} fill="none" className="stroke-ink-3" strokeWidth={1.5} strokeDasharray="1.5 5" strokeLinecap="round" />
        <circle cx={80} cy={80} r={r + 9} fill="none" className="stroke-ink/40" strokeWidth={1} />
        <circle cx={80} cy={80} r={r - 9} fill="none" className="stroke-ink/40" strokeWidth={1} />
        <circle
          cx={80}
          cy={80}
          r={r}
          fill="none"
          className={over ? 'stroke-ink' : 'stroke-accent'}
          strokeWidth={10}
          strokeLinecap="round"
          strokeDasharray={`${share * length} ${length}`}
        />
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center">
        <span className="font-display text-[30px] leading-none tabular">{Math.round(eaten)}</span>
        <span className="mt-1 text-[12px] text-ink-2 tabular">/ {target} kcal</span>
      </div>
    </div>
  )
}

/** One nutrient: its name and grams in text (never colour alone), and a bar drawn in ink with a hatched track. */
function MacroBar({ macro, eaten, target }: { macro: Macro; eaten: number; target: number }) {
  const { t } = useT()
  const share = Math.min(eaten / Math.max(target, 1), 1)
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-[13px]">
        <span className="flex items-center gap-1.5 font-semibold">
          <span className="size-2.5 rounded-full" style={{ background: `var(--color-${macro})` }} aria-hidden="true" />
          {t.me.macros[macro]}
        </span>
        <span className="text-ink-2 tabular">{t.me.grams(Math.round(eaten), target)}</span>
      </div>
      <div className="hatch mt-1.5 h-3 overflow-hidden rounded-full ring-1 ring-ink/40" role="meter" aria-valuemin={0} aria-valuemax={target} aria-valuenow={Math.round(eaten)} aria-label={t.me.macros[macro]}>
        <div className="h-full rounded-full" style={{ width: `${share * 100}%`, background: `var(--color-${macro})` }} />
      </div>
    </div>
  )
}

function Needs({ day, targets }: { day: Day; targets: Targets }) {
  const { t } = useT()
  const left = Math.round(targets.kcal - day.eaten.kcal)
  return (
    <section aria-labelledby="needs-title" className="rounded-card bg-card p-6 elev-card md:p-7">
      <h2 id="needs-title" className="flex items-center gap-2 text-[20px]"><Star />{t.me.need}</h2>
      <div className="mt-5 flex flex-col items-center gap-6 sm:flex-row sm:items-center">
        <EnergyRing eaten={day.eaten.kcal} target={targets.kcal} />
        <div className="w-full min-w-0 flex-1 space-y-3.5">
          <p className={cn('stamp text-[15px]', left < 0 && 'text-ink')}>{t.me.left(left)}</p>
          {MACROS.map((macro) => <MacroBar key={macro} macro={macro} eaten={day.eaten[macro]} target={targets[macro]} />)}
        </div>
      </div>
      <p className="mt-5 flex flex-wrap gap-x-3 text-[12px] text-ink-3 tabular">
        <span>{t.me.bmi(targets.bmi)}</span>
        <span>{t.me.resting(targets.resting)}</span>
      </p>
      <details className="mt-2 text-[12px] leading-relaxed text-ink-3">
        <summary className="cursor-pointer font-semibold text-ink-2">{t.me.how}</summary>
        <p className="mt-1">{t.me.method}</p>
      </details>
    </section>
  )
}

// ------------------------------------------------------------------------------------------- the week

/** kcal eaten on each of the 7 days up to this one: one series, a bar a day, the day's need as a dashed line.
 *  Hover or focus a bar for its number; the same numbers are in the table under it. */
function Week({ day, targets, onPick }: { day: Day; targets: Targets; onPick: (day: string) => void }) {
  const { t } = useT()
  const [hover, setHover] = useState<string | null>(null)
  const days = Array.from({ length: 7 }, (_, i) => shiftDay(day.day, i - 6))
  const values = days.map((d) => day.week[d] ?? 0)
  const top = Math.max(targets.kcal * 1.25, ...values, 1)
  const h = 120
  const y = (v: number) => h - (v / top) * h
  const label = (d: string) => {
    const [, m, dd] = d.split('-').map(Number)
    return `${m}/${dd}`
  }
  return (
    <section aria-labelledby="week-title" className="rounded-card bg-card p-6 elev-card">
      <h2 id="week-title" className="flex items-center gap-2 text-[20px]"><Star />{t.me.week}</h2>
      <p className="mt-1 text-[13px] text-ink-2">{t.me.weekSub}</p>
      <div className="relative mt-5">
        <svg viewBox={`0 0 280 ${h + 22}`} className="w-full overflow-visible" role="img" aria-label={t.me.weekCaption}>
          <line x1={0} x2={280} y1={h} y2={h} className="stroke-ink/50" strokeWidth={1} />
          <line x1={0} x2={280} y1={y(targets.kcal)} y2={y(targets.kcal)} className="stroke-ink-2" strokeWidth={1} strokeDasharray="4 4" />
          {days.map((d, i) => {
            const v = values[i]
            const x = i * 40 + 8
            const barTop = y(v)
            const on = d === day.day
            return (
              <g key={d}>
                {v > 0 && (
                  <path
                    d={`M${x} ${h}V${barTop + 4}q0 -4 4 -4h16q4 0 4 4V${h}Z`}
                    className={on ? 'fill-accent' : 'fill-ink-3'}
                    opacity={hover && hover !== d ? 0.5 : 1}
                  />
                )}
                <rect
                  x={i * 40}
                  y={0}
                  width={40}
                  height={h + 22}
                  fill="transparent"
                  tabIndex={0}
                  aria-label={`${label(d)}: ${Math.round(v)} kcal`}
                  onPointerEnter={() => setHover(d)}
                  onPointerLeave={() => setHover(null)}
                  onFocus={() => setHover(d)}
                  onBlur={() => setHover(null)}
                  onClick={() => onPick(d)}
                  className="cursor-pointer outline-none"
                />
                <text x={x + 12} y={h + 16} textAnchor="middle" className={cn('text-[10px] tabular', on ? 'fill-ink font-bold' : 'fill-ink-2')}>{label(d)}</text>
                {on && v > 0 && <text x={x + 12} y={barTop - 6} textAnchor="middle" className="fill-ink text-[10px] font-bold tabular">{Math.round(v)}</text>}
              </g>
            )
          })}
        </svg>
        {hover && (
          <div
            className="pointer-events-none absolute -top-2 rounded-lg bg-ink px-2.5 py-1.5 text-[12px] font-semibold text-on-ink tabular"
            style={{ left: `calc(${((days.indexOf(hover) + 0.5) / 7) * 100}% - 40px)` }}
          >
            {label(hover)} · {Math.round(day.week[hover] ?? 0)} kcal
          </div>
        )}
      </div>
      <details className="mt-3 text-[12px]">
        <summary className="cursor-pointer font-semibold text-ink-2">{t.me.weekCaption}</summary>
        <table className="mt-2 w-full tabular">
          <thead><tr className="text-left text-ink-3"><th className="font-semibold">{t.me.weekDay}</th><th className="text-right font-semibold">{t.me.weekKcal}</th></tr></thead>
          <tbody>{days.map((d, i) => <tr key={d} className="border-t border-line"><td className="py-1">{d}</td><td className="text-right">{Math.round(values[i])}</td></tr>)}</tbody>
        </table>
      </details>
    </section>
  )
}

// ------------------------------------------------------------------------------------------- adding a meal

function DishPicker({ day, onClose }: { day: string; onClose: () => void }) {
  const { t, name, other } = useT()
  const meta = useQuery({ queryKey: ['meta'], queryFn: api.meta, staleTime: Infinity })
  const { add } = useMeals()
  const [query, setQuery] = useState('')
  const [chosen, setChosen] = useState<DishCard | null>(null)
  const [portion, setPortion] = useState(1)
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    const all = meta.data?.dishes ?? []
    return q ? all.filter((d) => [d.zh, d.en, ...d.names].some((n) => n.toLowerCase().includes(q))) : all
  }, [meta.data, query])
  const log = () => {
    if (!chosen) return
    add.mutate({ day, dish: chosen.id, portion }, {
      onSuccess: (result) => {
        if (result.new_stamp) toast(t.me.stamped(name(chosen)), name(chosen))
        onClose()
      },
    })
  }
  return (
    <Sheet title={t.me.pickTitle} onClose={onClose} closeLabel={t.estimate.close}>
      <label className="relative block">
        <Search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.me.pickPlaceholder} autoFocus className={cn(field, 'pl-10')} />
      </label>
      <ul className="mt-3 max-h-[46dvh] space-y-1 overflow-y-auto pr-1">
        {shown.map((dish) => (
          <li key={dish.id}>
            <button
              type="button"
              onClick={() => setChosen(dish)}
              aria-pressed={chosen?.id === dish.id}
              className={cn('flex w-full items-center gap-3 rounded-2xl p-1.5 pr-3 text-left transition', chosen?.id === dish.id ? 'seal' : 'hover:bg-fill')}
            >
              <span className="framed block size-12 shrink-0 overflow-hidden rounded-xl bg-fill"><Photo src={dish.photo} sizes="64px" /></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-bold">{name(dish)}</span>
                <span className="block truncate text-[12px] text-ink-2">{other(dish)}</span>
              </span>
              <span className="shrink-0 text-[13px] text-ink-2 tabular">{t.me.perServing(dish.sold?.kcal ?? dish.kcal)}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <Portion value={portion} onChange={setPortion} />
        <button type="button" disabled={!chosen || add.isPending} onClick={log} className={primary}>
          <Plus size={17} />
          {t.me.log}
        </button>
      </div>
    </Sheet>
  )
}

function ManualMeal({ day, onClose }: { day: string; onClose: () => void }) {
  const { t, lang } = useT()
  const { add } = useMeals()
  const errorText = useErrorText()
  const [name, setName] = useState('')
  const [values, setValues] = useState<Totals>({ kcal: 0, protein: 0, fat: 0, carbs: 0 })
  const [portion, setPortion] = useState(1)
  const num = (key: keyof Totals, label: string, unit: string) => (
    <label className="block text-[13px] font-semibold text-ink-2">
      {label}
      <span className="relative mt-1.5 block">
        <input type="number" inputMode="decimal" min={0} step="any" value={values[key]} onChange={(e) => setValues((v) => ({ ...v, [key]: Number(e.target.value) }))} className={cn(field, 'pr-12 tabular')} />
        <span className="pointer-events-none absolute inset-y-0 right-3.5 grid place-items-center text-[13px] font-medium text-ink-3">{unit}</span>
      </span>
    </label>
  )
  return (
    <Sheet title={t.me.manual} onClose={onClose} closeLabel={t.estimate.close}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          add.mutate({ day, source: 'manual', portion, ...(lang === 'en' ? { name_zh: name, name_en: name } : { name_zh: name }), ...values }, { onSuccess: onClose })
        }}
        className="space-y-4"
      >
        <label className="block text-[13px] font-semibold text-ink-2">
          {t.me.name}
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t.me.namePlaceholder} required maxLength={60} className={cn(field, 'mt-1.5')} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          {num('kcal', 'kcal', 'kcal')}
          {num('protein', t.me.macros.protein, 'g')}
          {num('fat', t.me.macros.fat, 'g')}
          {num('carbs', t.me.macros.carbs, 'g')}
        </div>
        {add.error && <p role="alert" className="rounded-xl bg-accent-soft px-3.5 py-2.5 text-[14px] text-accent-ink">{errorText(add.error)}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <Portion value={portion} onChange={setPortion} />
          <button type="submit" disabled={add.isPending} className={primary}><Plus size={17} />{t.me.log}</button>
        </div>
      </form>
    </Sheet>
  )
}

// ------------------------------------------------------------------------------------------- the day

function MealList({ day }: { day: Day }) {
  const { t, lang } = useT()
  const { remove } = useMeals()
  if (!day.meals.length) {
    return (
      <div className="flex flex-col items-center rounded-tile py-6 text-center">
        <Bowl className="w-[150px]" />
        <p className="mt-3 text-[14px] text-ink-2">{t.me.none}</p>
      </div>
    )
  }
  return (
    <ul className="divide-y divide-line">
      {day.meals.map((meal) => {
        const title = lang === 'en' ? meal.name_en : meal.name_zh
        const body = (
          <>
            <span className="framed grid size-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-fill">
              {meal.photo ? <Photo src={meal.photo} sizes="64px" /> : <UtensilsCrossed size={18} className="text-ink-3" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-bold">{title}{meal.portion !== 1 && <span className="font-medium text-ink-2"> × {meal.portion}</span>}</span>
              <span className="block truncate text-[12px] text-ink-2 tabular">
                {t.me.sources[meal.source]} · P {meal.protein} · F {meal.fat} · C {meal.carbs} g
              </span>
            </span>
            <span className="shrink-0 font-display text-[17px] tabular">{Math.round(meal.kcal)}<span className="ml-0.5 font-sans text-[11px] text-ink-2">kcal</span></span>
          </>
        )
        return (
          <li key={meal.id} className="flex items-center gap-3 py-2.5">
            {meal.dish ? <Link to={`/dish/${meal.dish}`} className="flex min-w-0 flex-1 items-center gap-3">{body}</Link> : <div className="flex min-w-0 flex-1 items-center gap-3">{body}</div>}
            <button type="button" onClick={() => remove.mutate(meal.id)} aria-label={`${t.me.remove} ${title}`} className="grid size-9 shrink-0 place-items-center rounded-full text-ink-3 transition hover:bg-fill hover:text-ink">
              <Trash2 size={16} />
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function Suggestions({ day }: { day: Day }) {
  const { t, name } = useT()
  const { add } = useMeals()
  if (!day.suggestions.length || !day.left) return null
  return (
    <section aria-labelledby="suggest-title" className="mt-10">
      <h2 id="suggest-title" className="text-[24px] md:text-[28px]">{t.me.suggestTitle}</h2>
      <Ornament className="mt-2" />
      <p className="mt-1.5 text-[14px] text-ink-2">{t.me.suggestSub}</p>
      <ul className="mt-5 grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 lg:grid-cols-6">
        {day.suggestions.map((s) => {
          const grams = Math.round(Math.min(s.serving[s.fills], Math.max(day.left![s.fills], 0)))
          return (
            <li key={s.dish} className="min-w-0">
              <Link to={`/dish/${s.dish}`} className="group block">
                <span className="block rounded-[calc(var(--radius-tile)+5px)] photo-card transition-shadow group-hover:elev-lift">
                  <span className="framed block aspect-[4/3] overflow-hidden rounded-tile bg-fill"><Photo src={s.photo} sizes="200px" /></span>
                </span>
                <span className="mt-2 block truncate px-0.5 text-[15px] font-bold">{name(s)}</span>
              </Link>
              <p className="mt-1 px-0.5"><span className="stamp text-[11px]">{t.me.fills(t.me.macros[s.fills], grams)}</span></p>
              <p className="mt-1.5 px-0.5 text-[12px] text-ink-2 tabular">{s.serving.kcal} kcal · {t.me.after(Math.round(day.left!.kcal - s.serving.kcal))}</p>
              <button
                type="button"
                onClick={() => add.mutate({ day: day.day, dish: s.dish, portion: 1 }, { onSuccess: (r) => { if (r.new_stamp) toast(t.me.stamped(name(s)), name(s)) } })}
                className="mt-2 inline-flex h-8 items-center gap-1 rounded-full px-3 text-[12px] font-semibold ring-1 ring-ink/45 transition hover:bg-fill"
              >
                <Plus size={13} />
                {t.me.log}
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function PassportCard() {
  const { t } = useT()
  const passport = usePassport(true)
  const meta = useQuery({ queryKey: ['meta'], queryFn: api.meta, staleTime: Infinity })
  const n = Object.keys(passport.data?.stamps ?? {}).length
  return (
    <Link to="/passport" className="group flex items-center gap-4 rounded-card bg-card p-5 elev-card transition-shadow hover:elev-lift">
      <Booklet className="w-[92px] shrink-0" />
      <span className="min-w-0">
        <span className="block font-display text-[20px]">{t.me.passport}</span>
        <span className="mt-1 block text-[14px] text-ink-2 tabular">{t.me.passportCta(n, meta.data?.dishes.length ?? 74)}</span>
      </span>
      <ChevronRight size={18} className="ml-auto shrink-0 text-ink-3 transition group-hover:translate-x-0.5" />
    </Link>
  )
}

function Diary({ name, targets, profile }: { name: string; targets: Targets; profile: Profile }) {
  const { t, lang } = useT()
  const { logout } = useAccount()
  const [day, setDay] = useState(today())
  const [adding, setAdding] = useState<'photo' | 'site' | 'manual' | 'profile' | null>(null)
  const query = useDay(day, true)
  const data = query.data
  const isToday = day === today()
  const dateLabel = new Date(`${day}T12:00:00`).toLocaleDateString(lang === 'en' ? 'en' : 'zh-TW', { month: 'long', day: 'numeric', weekday: 'short' })
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[32px] leading-tight md:text-[44px]">{t.me.title}</h1>
          <Ornament className="mt-3" />
          <p className="mt-2.5 text-[15px] text-ink-2">{t.me.hello(name)}</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setAdding('profile')} className={secondary}><Pencil size={15} />{t.me.edit}</button>
          <button type="button" onClick={() => logout.mutate()} className={secondary} aria-label={t.me.logout} title={t.me.logout}><LogOut size={15} /></button>
        </div>
      </div>

      <div className="mt-6 flex items-center gap-2">
        <button type="button" onClick={() => setDay(shiftDay(day, -1))} aria-label={t.me.prevDay} className="grid size-10 place-items-center rounded-full ring-1 ring-ink/45 transition hover:bg-card"><ChevronLeft size={18} /></button>
        <p className="min-w-[9em] text-center font-display text-[18px]">{isToday ? `${t.me.today} · ` : ''}{dateLabel}</p>
        <button type="button" onClick={() => setDay(shiftDay(day, 1))} disabled={isToday} aria-label={t.me.nextDay} className="grid size-10 place-items-center rounded-full ring-1 ring-ink/45 transition hover:bg-card disabled:opacity-30"><ChevronRight size={18} /></button>
      </div>

      {data && (
        <>
          <div className="mt-5 grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
            <div className="space-y-5">
              <Needs day={data} targets={data.targets ?? targets} />
              <section aria-labelledby="meals-title" className="rounded-card bg-card p-6 elev-card">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 id="meals-title" className="flex items-center gap-2 text-[20px]"><Star />{t.me.meals}</h2>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2">
                  <AddButton icon={<Camera size={19} />} label={t.me.byPhoto} onClick={() => setAdding('photo')} strong />
                  <AddButton icon={<Search size={19} />} label={t.me.fromSite} onClick={() => setAdding('site')} />
                  <AddButton icon={<NotebookPen size={19} />} label={t.me.manual} onClick={() => setAdding('manual')} />
                </div>
                <div className="mt-4"><MealList day={data} /></div>
              </section>
            </div>
            <div className="space-y-5">
              <Week day={data} targets={data.targets ?? targets} onPick={setDay} />
              <PassportCard />
            </div>
          </div>
          <Suggestions day={data} />
        </>
      )}

      {adding === 'site' && <DishPicker day={day} onClose={() => setAdding(null)} />}
      {adding === 'manual' && <ManualMeal day={day} onClose={() => setAdding(null)} />}
      {adding === 'photo' && <MealPhoto day={day} onClose={() => setAdding(null)} />}
      {adding === 'profile' && (
        <Sheet title={t.me.profileTitle} onClose={() => setAdding(null)} closeLabel={t.estimate.close}>
          <ProfileForm initial={profile} onDone={() => setAdding(null)} />
        </Sheet>
      )}
    </div>
  )
}

function AddButton({ icon, label, onClick, strong }: { icon: ReactNode; label: string; onClick: () => void; strong?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex flex-col items-center justify-center gap-1.5 rounded-2xl px-2 py-3.5 text-[13px] font-semibold transition',
        strong ? 'bg-accent text-white hover:brightness-95' : 'ring-1 ring-ink/45 hover:bg-fill',
      )}
    >
      {icon}
      {label}
    </button>
  )
}

export function MePage() {
  const { t } = useT()
  useTitle(t.me.title)
  const me = useMe()
  const data = me.data
  return (
    <div className="mx-auto max-w-6xl px-5 pt-8 md:px-8 md:pt-12">
      {data && !data.user && (
        <>
          <h1 className="text-center text-[34px] leading-tight md:text-[48px]">{t.me.title}</h1>
          <Ornament center className="mt-4" />
          <p className="mx-auto mt-3 max-w-xl text-balance text-center text-[15px] leading-relaxed text-ink-2">{t.me.sub}</p>
          <div className="mt-8"><AuthCard /></div>
        </>
      )}
      {data?.user && !data.profile && (
        <div className="mx-auto max-w-lg">
          <h1 className="text-[32px] leading-tight md:text-[40px]">{t.me.profileTitle}</h1>
          <Ornament className="mt-3" />
          <p className="mt-2.5 text-[15px] text-ink-2">{t.me.profileSub}</p>
          <div className="mt-6 rounded-card bg-card p-6 elev-card"><ProfileForm initial={null} /></div>
        </div>
      )}
      {data?.user && data.profile && data.targets && <Diary name={data.user.username} targets={data.targets} profile={data.profile} />}
    </div>
  )
}
