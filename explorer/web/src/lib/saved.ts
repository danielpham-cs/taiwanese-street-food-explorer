// Dishes the person saved, kept in this browser only (there are no accounts).
import { useSyncExternalStore } from 'react'

const KEY = 'saved-dishes'
const listeners = new Set<() => void>()
let cache: string[] | null = null

function read(): string[] {
  if (cache) return cache
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    cache = Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : []
  } catch {
    cache = []
  }
  return cache
}

function write(ids: string[]) {
  cache = ids
  try {
    localStorage.setItem(KEY, JSON.stringify(ids))
  } catch {
    // private browsing: saved for this visit only
  }
  listeners.forEach((listener) => listener())
}

/** Newest first. */
export function toggleSaved(id: string) {
  const ids = read()
  write(ids.includes(id) ? ids.filter((x) => x !== id) : [id, ...ids])
}

export function useSaved(): string[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      const onStorage = (event: StorageEvent) => {
        if (event.key === KEY) {
          cache = null
          listener()
        }
      }
      window.addEventListener('storage', onStorage)
      return () => {
        listeners.delete(listener)
        window.removeEventListener('storage', onStorage)
      }
    },
    read,
    () => [],
  )
}
