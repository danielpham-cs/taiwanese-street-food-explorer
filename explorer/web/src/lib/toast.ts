// A short message at the bottom of the page that goes away by itself ("蓋章了！").
import { useSyncExternalStore } from 'react'

export type Toast = { id: number; text: string; stamp?: string }
let toasts: Toast[] = []
let next = 1
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((listener) => listener())

/** `stamp`: a dish's name, shown as a seal beside the message */
export function toast(text: string, stamp?: string) {
  const item = { id: next++, text, stamp }
  toasts = [...toasts, item]
  emit()
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== item.id)
    emit()
  }, 3600)
}

export function useToasts(): Toast[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => toasts,
    () => toasts,
  )
}
