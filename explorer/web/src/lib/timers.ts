// Kitchen timers for cook mode. They live here rather than in the cook mode screen, so leaving it (the back
// button, a tap on ✕) doesn't stop a pot that is still simmering: the timer keeps going and still rings.
import { useEffect, useState, useSyncExternalStore } from 'react'

export type Timer = {
  id: number
  key: string // recipe:step:seconds, so a step's button finds its own timer
  recipe: string
  dish: string
  step: number // from 0
  label: string // "15 分鐘"
  seconds: number
  endsAt: number | null // while running
  left: number // seconds left, while paused
  done: boolean
}

let timers: Timer[] = []
let nextId = 1
const listeners = new Set<() => void>()
const pending = new Map<number, number>()
let audio: AudioContext | null = null

function set(next: Timer[]) {
  timers = next
  listeners.forEach((listener) => listener())
}
const update = (id: number, change: (timer: Timer) => Timer) => set(timers.map((t) => (t.id === id ? change(t) : t)))

function schedule(timer: Timer) {
  window.clearTimeout(pending.get(timer.id))
  if (timer.endsAt != null) pending.set(timer.id, window.setTimeout(() => finish(timer.id), timer.endsAt - Date.now()))
}

function finish(id: number) {
  pending.delete(id)
  update(id, (t) => ({ ...t, endsAt: null, left: 0, done: true }))
  ring()
}

/** Three short beeps, twice, and a buzz where the phone can. */
function ring() {
  navigator.vibrate?.([300, 150, 300, 150, 300])
  if (!audio) return
  const start = audio.currentTime + 0.05
  for (let i = 0; i < 6; i++) {
    const at = start + i * 0.28 + (i >= 3 ? 0.5 : 0)
    const tone = audio.createOscillator()
    const gain = audio.createGain()
    tone.frequency.value = 880
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(0.3, at + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.18)
    tone.connect(gain).connect(audio.destination)
    tone.start(at)
    tone.stop(at + 0.2)
  }
}

export function startTimer(start: Pick<Timer, 'key' | 'recipe' | 'dish' | 'step' | 'label' | 'seconds'>) {
  // browsers only let a page make sound after a tap, and starting a timer is one
  try {
    audio ??= new AudioContext()
    void audio.resume()
  } catch {
    audio = null
  }
  const timer: Timer = { ...start, id: nextId++, endsAt: Date.now() + start.seconds * 1000, left: start.seconds, done: false }
  set([...timers, timer])
  schedule(timer)
}

export function pauseTimer(id: number) {
  window.clearTimeout(pending.get(id))
  pending.delete(id)
  update(id, (t) => (t.endsAt == null ? t : { ...t, left: Math.max(0, (t.endsAt - Date.now()) / 1000), endsAt: null }))
}

export function resumeTimer(id: number) {
  update(id, (t) => (t.endsAt != null || t.done ? t : { ...t, endsAt: Date.now() + t.left * 1000 }))
  const timer = timers.find((t) => t.id === id)
  if (timer) schedule(timer)
}

export function removeTimer(id: number) {
  window.clearTimeout(pending.get(id))
  pending.delete(id)
  set(timers.filter((t) => t.id !== id))
}

/** Seconds left on a timer at a moment. */
export const secondsLeft = (timer: Timer, now: number) => (timer.endsAt == null ? timer.left : Math.max(0, (timer.endsAt - now) / 1000))

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useTimers(): Timer[] {
  return useSyncExternalStore(subscribe, () => timers)
}

/** The time now, updated four times a second while any timer is counting down. */
export function useNow(): number {
  const running = useTimers().some((t) => t.endsAt != null)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return
    setNow(Date.now())
    const tick = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(tick)
  }, [running])
  return now
}
