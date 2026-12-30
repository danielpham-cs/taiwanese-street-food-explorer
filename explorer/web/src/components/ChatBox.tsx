// A small chat in the corner. The server searches the site for each message and Claude answers from what it
// found (explorer/chat.py); the dishes found are shown as links under the reply. On a dish page the page tells
// the server which dish and recipe is open, so "這道要怎麼做？" works.
import { ArrowUp, MessageCircle, RotateCcw, X } from 'lucide-react'
import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { api, photoAt, type ChatEvent, type ChatLink } from '../api'
import { useT } from '../i18n'
import { cn } from '../lib/cn'

type Message = { role: 'user' | 'assistant'; text: string; dishes?: ChatLink[]; error?: string; pending?: boolean }

const STORE = 'chat-messages'

// Open or closed, shared with the bottom bar on phones, which holds the chat's button there (AppShell).
let chatOpen = false
const openListeners = new Set<() => void>()
export function setChatOpen(next: boolean | ((open: boolean) => boolean)) {
  chatOpen = typeof next === 'function' ? next(chatOpen) : next
  openListeners.forEach((listener) => listener())
}
export function useChatOpen(): boolean {
  return useSyncExternalStore((listener) => {
    openListeners.add(listener)
    return () => openListeners.delete(listener)
  }, () => chatOpen)
}

function load(): Message[] {
  try {
    const value = JSON.parse(sessionStorage.getItem(STORE) ?? '[]')
    return Array.isArray(value) ? value.filter((m) => !m.pending) : []
  } catch {
    return []
  }
}

/** **bold** and lines starting with "- " or "1. ", which is all the formatting a short reply uses. */
function Rich({ text }: { text: string }) {
  const inline = (line: string) =>
    line.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
      part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : <Fragment key={i}>{part}</Fragment>)
  const out: ReactNode[] = []
  let items: ReactNode[] = []
  const flush = () => {
    if (items.length) out.push(<ul key={`l${out.length}`} className="my-1 list-disc space-y-0.5 pl-5">{items}</ul>)
    items = []
  }
  text.split('\n').forEach((line, i) => {
    const item = line.match(/^\s*(?:[-•*]|\d+[.)])\s+(.*)$/)
    if (item) {
      items.push(<li key={i}>{inline(item[1])}</li>)
      return
    }
    flush()
    if (line.trim()) out.push(<p key={i} className="my-1 first:mt-0 last:mb-0">{inline(line.replace(/^#+\s*/, ''))}</p>)
  })
  flush()
  return <>{out}</>
}

export function ChatBox() {
  const { t, lang } = useT()
  const { pathname, search } = useLocation()
  const open = useChatOpen()
  const setOpen = setChatOpen
  const [messages, setMessages] = useState<Message[]>(load)
  const [draft, setDraft] = useState('')
  const busy = messages.some((m) => m.pending)
  const list = useRef<HTMLDivElement>(null)
  const abort = useRef<AbortController | null>(null)

  // the dish page being read, if any
  const dish = pathname.match(/^\/dish\/([^/]+)/)?.[1]
  const recipe = dish ? new URLSearchParams(search).get('r') ?? undefined : undefined

  useEffect(() => {
    sessionStorage.setItem(STORE, JSON.stringify(messages.filter((m) => !m.pending)))
    list.current?.scrollTo({ top: list.current.scrollHeight })
  }, [messages])
  useEffect(() => () => abort.current?.abort(), [])

  const update = (change: (last: Message) => Message) =>
    setMessages((all) => [...all.slice(0, -1), change(all[all.length - 1])])

  async function send(text: string) {
    const message = text.trim()
    if (!message || busy) return
    const history = messages.filter((m) => !m.error).map(({ role, text }) => ({ role, text }))
    setDraft('')
    setMessages((all) => [...all, { role: 'user', text: message }, { role: 'assistant', text: '', pending: true }])
    abort.current = new AbortController()
    try {
      await api.chat({ message, history, dish, recipe, lang }, (event: ChatEvent) => {
        if (event.type === 'dishes') update((last) => ({ ...last, dishes: event.dishes }))
        else if (event.type === 'text') update((last) => ({ ...last, text: last.text + event.text }))
        else if (event.type === 'error') update((last) => ({ ...last, text: '', error: t.chat.errors[event.code] ?? t.chat.errors.failed }))
        else if (event.type === 'done' && event.truncated) update((last) => ({ ...last, text: `${last.text}…` }))
      }, abort.current.signal)
    } catch (error) {
      if ((error as Error).name !== 'AbortError') update((last) => ({ ...last, text: '', error: t.chat.errors.offline }))
    } finally {
      update((last) => ({ ...last, pending: false, error: last.error ?? (last.text ? undefined : t.chat.errors.failed) }))
    }
  }

  const starters = dish ? t.chat.startersDish : t.chat.starters

  return (
    <div className="print:hidden">
      {open && (
        <section
          aria-label={t.chat.title}
          className="pop fixed bottom-[calc(max(env(safe-area-inset-bottom),14px)_+_76px)] right-4 z-50 flex h-[min(560px,calc(100dvh-170px))] w-[min(380px,calc(100vw-2rem))] flex-col overflow-hidden rounded-card bg-card text-ink elev-lift md:bottom-24 md:right-6"
        >
          <header className="flex items-start gap-3 border-b border-line px-5 py-4">
            <div className="min-w-0 flex-1">
              <h2 className="text-[16px] font-extrabold tracking-tight">{t.chat.title}</h2>
              <p className="mt-0.5 text-[12px] leading-snug text-ink-3">{t.chat.note}</p>
            </div>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => { abort.current?.abort(); setMessages([]) }}
                aria-label={t.chat.clear}
                title={t.chat.clear}
                className="grid size-8 place-items-center rounded-full text-ink-3 transition hover:bg-fill hover:text-ink"
              >
                <RotateCcw size={15} />
              </button>
            )}
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t.chat.close}
              className="grid size-8 place-items-center rounded-full text-ink-3 transition hover:bg-fill hover:text-ink"
            >
              <X size={17} />
            </button>
          </header>

          <div ref={list} className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
            {messages.length === 0 && (
              <div className="px-1">
                <p className="text-[14px] leading-relaxed text-ink-2">{t.chat.hello}</p>
                <div className="mt-3 flex flex-col items-start gap-2">
                  {starters.map((starter) => (
                    <button
                      key={starter}
                      type="button"
                      onClick={() => void send(starter)}
                      className="rounded-full bg-fill px-3.5 py-2 text-left text-[13px] font-medium transition hover:bg-fill-2"
                    >
                      {starter}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((m, i) => (
              <div key={i} className={cn('flex flex-col', m.role === 'user' ? 'items-end' : 'items-start')}>
                <div
                  className={cn(
                    'max-w-[88%] rounded-[18px] px-3.5 py-2.5 text-[14px] leading-relaxed',
                    m.role === 'user' ? 'bg-ink text-on-ink' : 'bg-fill text-ink',
                    m.error && 'bg-accent-soft',
                  )}
                >
                  {m.error ?? (m.text ? <Rich text={m.text} /> : <span className="inline-flex gap-1 py-1" aria-label={t.chat.thinking}>
                    <span className="size-1.5 animate-pulse rounded-full bg-ink-3" />
                    <span className="size-1.5 animate-pulse rounded-full bg-ink-3 [animation-delay:150ms]" />
                    <span className="size-1.5 animate-pulse rounded-full bg-ink-3 [animation-delay:300ms]" />
                  </span>)}
                </div>
                {m.role === 'assistant' && !m.error && !m.pending && m.dishes && m.dishes.length > 0 && (
                  <div className="mt-2 flex max-w-full flex-wrap gap-1.5">
                    {m.dishes.slice(0, 4).map((link) => (
                      <Link
                        key={link.recipe}
                        to={`/dish/${link.dish}?r=${link.recipe}`}
                        className="inline-flex h-9 items-center gap-2 rounded-full bg-card pl-1 pr-3 text-[13px] font-semibold ring-1 ring-ink/45 transition hover:ring-ink-3"
                      >
                        <img src={photoAt(link.photo, 160)} alt="" className="size-7 rounded-full object-cover" />
                        {lang === 'en' ? link.en : link.zh}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          <form
            onSubmit={(event) => { event.preventDefault(); void send(draft) }}
            className="flex items-end gap-2 border-t border-line p-3"
          >
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault()
                  void send(draft)
                }
              }}
              rows={1}
              maxLength={500}
              placeholder={t.chat.placeholder}
              aria-label={t.chat.placeholder}
              className="max-h-28 min-h-10 flex-1 resize-none rounded-2xl bg-fill px-3.5 py-2.5 text-[14px] outline-none placeholder:text-ink-3 focus:ring-2 focus:ring-ink/10"
            />
            <button
              type="submit"
              disabled={busy || !draft.trim()}
              aria-label={t.chat.send}
              className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-on-ink transition disabled:opacity-30"
            >
              <ArrowUp size={18} strokeWidth={2.6} />
            </button>
          </form>
        </section>
      )}

      {/* tablets and computers; on phones the button is in the bottom bar (AppShell) */}
      <div className="fixed bottom-6 right-6 z-50 hidden md:block">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={open ? t.chat.close : t.chat.open}
          aria-expanded={open}
          className="grid size-14 place-items-center rounded-full bg-ink text-on-ink elev-bar transition active:scale-95"
        >
          {open ? <X size={24} /> : <MessageCircle size={24} strokeWidth={2.2} />}
        </button>
      </div>
    </div>
  )
}
