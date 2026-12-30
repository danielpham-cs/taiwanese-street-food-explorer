// 版畫模式: recipe photos drawn as engravings by the server (explorer/ink.py) instead of shown as photos. Off by
// default, kept in this browser.
import { useSyncExternalStore } from 'react'

const KEY = 'explorer.ink'
const listeners = new Set<() => void>()
let on: boolean | null = null

function read(): boolean {
  if (on === null) {
    try {
      on = localStorage.getItem(KEY) === '1'
    } catch {
      on = false
    }
  }
  return on
}

export function setInk(next: boolean) {
  on = next
  try {
    localStorage.setItem(KEY, next ? '1' : '0')
  } catch {}
  listeners.forEach((listener) => listener())
}

export function useInk(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    read,
    () => false,
  )
}
