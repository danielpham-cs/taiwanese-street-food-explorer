import { useEffect, useState } from 'react'

export type Theme = 'light' | 'dark'

const KEY = 'theme'

function current(): Theme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
}

/** Light or dark. index.html sets the first value before the page paints; a choice made here is saved.
 *  Until the visitor chooses, the page follows the system setting, also when it changes. */
export function useTheme() {
  const [theme, setThemeState] = useState<Theme>(current)

  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)')
    const follow = () => {
      let saved: string | null = null
      try {
        saved = localStorage.getItem(KEY)
      } catch {}
      if (saved) return
      const next: Theme = media.matches ? 'dark' : 'light'
      document.documentElement.dataset.theme = next
      setThemeState(next)
    }
    media.addEventListener('change', follow)
    return () => media.removeEventListener('change', follow)
  }, [])

  const setTheme = (next: Theme) => {
    document.documentElement.dataset.theme = next
    try {
      localStorage.setItem(KEY, next)
    } catch {}
    setThemeState(next)
  }

  return { theme, setTheme }
}
