import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Name } from '../api'
import { en } from './en'
import { zh, type Dict } from './zh'

export type Lang = 'zh' | 'en'
const dictionaries: Record<Lang, Dict> = { zh, en }
const KEY = 'explorer.lang'

function initialLang(): Lang {
  const asked = new URLSearchParams(location.search).get('lang')
  if (asked === 'zh' || asked === 'en') return asked
  const saved = localStorage.getItem(KEY)
  return saved === 'en' ? 'en' : 'zh'
}

type LangContextValue = {
  lang: Lang
  t: Dict
  setLang: (lang: Lang) => void
  /** an ingredient or dish name in the reader's language */
  name: (item: Name) => string
  /** the other language's name, shown smaller beside it */
  other: (item: Name) => string
  list: (items: string[]) => string
}

const LangContext = createContext<LangContextValue | null>(null)

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(initialLang)
  useEffect(() => {
    localStorage.setItem(KEY, lang)
    document.documentElement.lang = dictionaries[lang].htmlLang
  }, [lang])
  const value = useMemo<LangContextValue>(() => {
    const t = dictionaries[lang]
    return {
      lang,
      t,
      setLang,
      name: (item) => (lang === 'en' ? item.en : item.zh),
      other: (item) => (lang === 'en' ? item.zh : item.en),
      list: (items) => items.join(t.listSep),
    }
  }, [lang])
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>
}

export function useT(): LangContextValue {
  const value = useContext(LangContext)
  if (!value) throw new Error('useT outside LangProvider')
  return value
}
