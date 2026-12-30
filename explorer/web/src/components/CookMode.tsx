// Cook mode: the method one step at a time, in big type, with large buttons to move on, the screen kept on,
// a timer for each time a step names, and the amounts of the ingredients the step uses. The open step is in
// the URL (?cook=3), so the phone's back button leaves cook mode and a reload stays on the same step.
import { BellRing, Check, ChevronLeft, ChevronRight, Pause, Play, Sun, Timer as TimerIcon, X } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import type { Recipe } from '../api'
import { useT } from '../i18n'
import { amount, tidy } from '../lib/amount'
import { cn } from '../lib/cn'
import { clock, durations, usedIn } from '../lib/cook'
import { meApi, useMe } from '../lib/me'
import { toast } from '../lib/toast'
import { pauseTimer, removeTimer, resumeTimer, secondsLeft, startTimer, useNow, useTimers, type Timer } from '../lib/timers'

/** The open step (from 0) or null, and the ways to open, move and close cook mode. */
export function useCook(steps: number) {
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const value = Number(params.get('cook'))
  const step = steps > 0 && Number.isInteger(value) && value >= 1 ? Math.min(value, steps) - 1 : null
  const withStep = (index: number | null) => (current: URLSearchParams) => {
    const next = new URLSearchParams(current)
    if (index == null) next.delete('cook')
    else next.set('cook', String(index + 1))
    return next
  }
  return {
    step,
    // a history entry of its own, so back closes it
    open: (index = 0) => setParams(withStep(index), { preventScrollReset: true, state: { cook: true } }),
    go: (index: number) => setParams(withStep(index), { replace: true, preventScrollReset: true, state: location.state }),
    close: () => {
      if ((location.state as { cook?: boolean } | null)?.cook) navigate(-1)
      else setParams(withStep(null), { replace: true, preventScrollReset: true })
    },
  }
}

/** Keeps the screen on while cook mode is open, where the browser allows it. */
function useAwake(): boolean | null {
  const [awake, setAwake] = useState<boolean | null>(null)
  useEffect(() => {
    if (!('wakeLock' in navigator)) {
      setAwake(false)
      return
    }
    let lock: WakeLockSentinel | null = null
    let left = false
    const take = async () => {
      try {
        const next = await navigator.wakeLock.request('screen')
        if (left) void next.release()
        else {
          lock = next
          setAwake(true)
        }
      } catch {
        setAwake(false)
      }
    }
    // the browser lets go of the lock whenever the page is hidden: take it again on the way back
    const again = () => {
      if (document.visibilityState === 'visible') void take()
    }
    void take()
    document.addEventListener('visibilitychange', again)
    return () => {
      left = true
      document.removeEventListener('visibilitychange', again)
      void lock?.release()
    }
  }, [])
  return awake
}

function TimerChip({ timer, now, recipe }: { timer: Timer; now: number; recipe: string }) {
  const { t } = useT()
  const running = timer.endsAt != null
  const where = `${timer.recipe === recipe ? '' : `${timer.dish} `}${t.cook.stepN(timer.step + 1)}`
  return (
    <li
      className={cn(
        'flex shrink-0 items-center gap-1 rounded-full py-1 pl-3.5 pr-1 text-[14px] font-semibold',
        timer.done ? 'animate-pulse bg-accent text-white' : 'bg-card elev-card',
      )}
    >
      {timer.done ? <BellRing size={15} aria-hidden="true" /> : <TimerIcon size={15} aria-hidden="true" className="text-ink-2" />}
      <span className="ml-1">{where}</span>
      <span className="ml-1.5 min-w-[3.2em] tabular" role="timer">{timer.done ? t.cook.done : clock(secondsLeft(timer, now))}</span>
      {!timer.done && (
        <button
          type="button"
          onClick={() => (running ? pauseTimer(timer.id) : resumeTimer(timer.id))}
          aria-label={running ? t.cook.pause : t.cook.resume}
          className="grid size-9 place-items-center rounded-full transition hover:bg-fill"
        >
          {running ? <Pause size={16} /> : <Play size={16} />}
        </button>
      )}
      <button
        type="button"
        onClick={() => removeTimer(timer.id)}
        aria-label={timer.done ? t.cook.dismiss : t.cook.cancel}
        className={cn('grid size-9 place-items-center rounded-full transition', timer.done ? 'hover:bg-white/20' : 'hover:bg-fill')}
      >
        {timer.done ? <Check size={16} /> : <X size={16} />}
      </button>
    </li>
  )
}

export function CookMode({ recipe, dish, step, onStep, onClose }: {
  recipe: Recipe
  dish: string
  step: number
  onStep: (index: number) => void
  onClose: () => void
}) {
  const { t, lang } = useT()
  const awake = useAwake()
  const timers = useTimers()
  const now = useNow()
  const dialog = useRef<HTMLDivElement>(null)
  const swipe = useRef<{ x: number; y: number } | null>(null)
  const count = recipe.steps.length
  const last = step === count - 1
  // times and ingredients are read from the Chinese step; English readers see the translation where there is one
  const text = recipe.steps[step]
  const english = lang === 'en' ? recipe.steps_en?.[step] : undefined
  const times = durations(text, lang)
  const uses = usedIn(text, recipe.ingredients)
  const me = useMe()
  const client = useQueryClient()
  // the last step done: a 做過 stamp in the passport, for someone logged in
  const finish = () => {
    if (me.data?.user) {
      meApi.stamp(recipe.dish, 'cooked').then((answer) => {
        if (answer.new) toast(t.passport.cookedNew, dish)
        client.invalidateQueries({ queryKey: ['passport'] })
      }, () => {})
    }
    onClose()
  }
  const next = () => (last ? finish() : onStep(step + 1))
  const prev = () => step > 0 && onStep(step - 1)

  // the page underneath stays put, and focus comes back to where it was
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog.current?.focus()
    return () => {
      document.body.style.overflow = overflow
      before?.focus?.()
    }
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
      if (event.key === 'Escape') onClose()
      else if (event.key === 'ArrowRight' || event.key === 'PageDown') next()
      else if (event.key === 'ArrowLeft' || event.key === 'PageUp') prev()
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const onPointerDown = (event: PointerEvent) => {
    swipe.current = event.pointerType === 'touch' ? { x: event.clientX, y: event.clientY } : null
  }
  const onPointerUp = (event: PointerEvent) => {
    const from = swipe.current
    swipe.current = null
    if (!from) return
    const dx = event.clientX - from.x
    const dy = event.clientY - from.y
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return
    if (dx < 0) next()
    else prev()
  }

  return (
    <div
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-labelledby="cook-title"
      tabIndex={-1}
      className="fixed inset-0 z-[70] flex flex-col bg-canvas text-ink outline-none print:hidden"
    >
      <header className="mx-auto flex w-full max-w-3xl items-center gap-3 px-4 pt-[max(env(safe-area-inset-top),12px)] md:px-8">
        <button
          type="button"
          onClick={onClose}
          aria-label={t.cook.close}
          className="-ml-1 grid size-11 shrink-0 place-items-center rounded-full transition hover:bg-card"
        >
          <X size={22} />
        </button>
        <div className="min-w-0 flex-1">
          <p id="cook-title" className="truncate text-[15px] font-bold">{dish}<span className="font-medium text-ink-2"> · {recipe.title}</span></p>
          <p className="flex items-center gap-1 text-[12px] text-ink-2">
            {awake != null && (
              <>
                <Sun size={12} aria-hidden="true" className={awake ? 'text-accent' : undefined} />
                {awake ? t.cook.awake : t.cook.notAwake}
              </>
            )}
          </p>
        </div>
        <p className="shrink-0 text-[15px] font-bold tabular" aria-live="polite">{t.cook.step(step + 1, count)}</p>
      </header>

      <nav aria-label={t.dish.steps} className="mx-auto mt-3 flex w-full max-w-3xl gap-1 px-4 md:px-8">
        {recipe.steps.map((_, i) => (
          <button
            key={i}
            type="button"
            onClick={() => onStep(i)}
            aria-label={t.cook.goTo(i + 1)}
            aria-current={i === step ? 'step' : undefined}
            className="group h-5 flex-1 py-2"
          >
            <span className={cn('block h-1 rounded-full transition-colors', i <= step ? 'bg-accent' : 'bg-fill-2 group-hover:bg-ink-3')} />
          </button>
        ))}
      </nav>

      {timers.length > 0 && (
        <ul className="no-scrollbar mx-auto mt-2 flex w-full max-w-3xl gap-2 overflow-x-auto px-4 py-1 md:px-8">
          {timers.map((timer) => <TimerChip key={timer.id} timer={timer} now={now} recipe={recipe.id} />)}
        </ul>
      )}

      <main
        className="mx-auto w-full max-w-3xl flex-1 touch-pan-y overflow-y-auto px-5 pb-6 pt-6 md:px-8 md:pt-10"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (swipe.current = null)}
      >
        <p key={step} className="rise text-pretty text-[26px] font-semibold leading-[1.6] md:text-[34px]" lang={english ? 'en' : 'zh-Hant'}>
          {english ?? tidy(text)}
        </p>

        {times.length > 0 && (
          <div className="mt-7 flex flex-wrap gap-2.5">
            {times.map((time) => {
              const key = `${recipe.id}:${step}:${time.seconds}`
              const timer = timers.find((x) => x.key === key && !x.done)
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    if (!timer) startTimer({ key, recipe: recipe.id, dish, step, label: time.label, seconds: time.seconds })
                    else if (timer.endsAt != null) pauseTimer(timer.id)
                    else resumeTimer(timer.id)
                  }}
                  className={cn(
                    'inline-flex h-14 items-center gap-2.5 rounded-full px-6 text-[18px] font-bold transition active:scale-[0.98]',
                    timer ? 'bg-accent-soft text-accent-ink' : 'bg-ink text-on-ink',
                  )}
                >
                  {timer ? (timer.endsAt != null ? <Pause size={20} /> : <Play size={20} />) : <TimerIcon size={20} />}
                  <span className="tabular">{timer ? clock(secondsLeft(timer, now)) : t.cook.timer(time.label)}</span>
                </button>
              )
            })}
          </div>
        )}
        {times.some((time) => /[～–]/.test(time.label)) && <p className="mt-2.5 text-[13px] text-ink-2">{t.cook.range}</p>}

        {uses.length > 0 && (
          <section className="mt-9 rounded-card bg-card p-5 elev-card md:p-6">
            <h2 className="text-[14px] font-semibold text-ink-2">{t.cook.uses}</h2>
            <ul className="mt-1 divide-y divide-line">
              {uses.map((line, i) => (
                <li key={`${line.raw}${i}`} className="flex items-baseline justify-between gap-4 py-2.5 text-[18px]">
                  <span className="min-w-0 font-medium">
                    {lang === 'en' ? line.en : line.label}
                    {lang === 'en' && <span className="ml-2 text-[14px] font-normal text-ink-2">{line.label}</span>}
                  </span>
                  <span className="shrink-0 font-semibold tabular">{amount(line, lang).text}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[12px] text-ink-3">{t.cook.usesNote}</p>
          </section>
        )}
        <p className="mt-8 hidden text-center text-[12px] text-ink-3 md:block">{t.cook.hint}</p>
      </main>

      <footer className="mx-auto grid w-full max-w-3xl grid-cols-[1fr_2fr] gap-3 px-4 pb-[max(env(safe-area-inset-bottom),14px)] pt-2 md:px-8">
        <button
          type="button"
          onClick={prev}
          disabled={step === 0}
          className="inline-flex h-16 items-center justify-center gap-1 rounded-full bg-card text-[18px] font-bold elev-card transition active:scale-[0.98] disabled:opacity-40"
        >
          <ChevronLeft size={22} />
          {t.cook.prev}
        </button>
        <button
          type="button"
          onClick={next}
          className="inline-flex h-16 items-center justify-center gap-1 rounded-full bg-ink text-[18px] font-bold text-on-ink transition active:scale-[0.98]"
        >
          {last ? t.cook.finish : t.cook.next}
          {last ? <Check size={22} className="ml-1" /> : <ChevronRight size={22} />}
        </button>
      </footer>
    </div>
  )
}
