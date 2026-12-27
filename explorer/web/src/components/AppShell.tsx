import { Camera, ChartBar, ChartScatter, MessageCircle, Moon, Refrigerator, Search, Sun, X, type LucideIcon } from 'lucide-react'
import { useEffect } from 'react'
import { Link, Outlet, ScrollRestoration, useLocation } from 'react-router'
import { useT, type Lang } from '../i18n'
import { cn } from '../lib/cn'
import { useTheme } from '../lib/theme'
import { ChatBox, setChatOpen, useChatOpen } from './ChatBox'
import { Logo } from './Logo'
import { PhotoSearchProvider, usePhotoSearch } from './PhotoSearch'

type NavItem = { to: string; label: string; icon: LucideIcon; match: (path: string) => boolean }

function useNavItems(): NavItem[] {
  const { t } = useT()
  return [
    { to: '/', label: t.nav.search, icon: Search, match: (p) => p === '/' || p.startsWith('/search') || p.startsWith('/dish/') },
    { to: '/fridge', label: t.nav.fridge, icon: Refrigerator, match: (p) => p.startsWith('/fridge') },
    { to: '/eval', label: t.nav.eval, icon: ChartBar, match: (p) => p.startsWith('/eval') },
    { to: '/space', label: t.nav.space, icon: ChartScatter, match: (p) => p.startsWith('/space') },
  ]
}

function LangSwitch() {
  const { lang, setLang, t } = useT()
  const option = (value: Lang, label: string) => (
    <button
      type="button"
      onClick={() => setLang(value)}
      aria-pressed={lang === value}
      className={cn(
        'h-8 min-w-10 rounded-full px-3 text-[13px] font-bold transition',
        lang === value ? 'bg-card text-ink elev-card' : 'text-ink-2 hover:text-ink',
      )}
    >
      {label}
    </button>
  )
  return (
    <div role="group" aria-label={t.lang.label} className="flex rounded-full bg-fill p-0.5">
      {option('zh', t.lang.zh)}
      {option('en', t.lang.en)}
    </div>
  )
}

function ThemeSwitch() {
  const { theme, setTheme } = useTheme()
  const { t } = useT()
  const dark = theme === 'dark'
  const label = dark ? t.theme.toLight : t.theme.toDark
  return (
    <button
      type="button"
      onClick={() => setTheme(dark ? 'light' : 'dark')}
      aria-label={label}
      title={label}
      className="grid size-9 place-items-center rounded-full bg-fill text-ink-2 transition hover:text-ink"
    >
      {dark ? <Sun size={17} strokeWidth={2.2} /> : <Moon size={17} strokeWidth={2.2} />}
    </button>
  )
}

function TopBar() {
  const items = useNavItems()
  const { pathname } = useLocation()
  const { t } = useT()
  return (
    <header className="sticky top-0 z-40 bg-canvas/80 backdrop-blur-xl print:hidden">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-5 md:h-[72px] md:px-8">
        <Link to="/" className="rounded-xl" aria-label={t.brand}>
          <Logo />
        </Link>
        <nav aria-label={t.nav.menu} className="ml-auto hidden items-center gap-1 rounded-full bg-card p-1 elev-card md:flex">
          {items.map((item) => {
            const active = item.match(pathname)
            return (
              <Link
                key={item.to}
                to={item.to}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex h-10 items-center gap-2 rounded-full px-4 text-[14px] font-semibold transition',
                  active ? 'bg-ink text-on-ink' : 'text-ink-2 hover:bg-fill hover:text-ink',
                )}
              >
                <item.icon size={16} strokeWidth={2.2} />
                {item.label}
              </Link>
            )
          })}
        </nav>
        <div className="ml-auto flex items-center gap-2 md:ml-2">
          <ThemeSwitch />
          <LangSwitch />
        </div>
      </div>
    </header>
  )
}

/** Marks the page while it scrolls down, so the floating buttons on a phone can step aside (styles.css). */
function useScrollDirection() {
  useEffect(() => {
    let last = window.scrollY
    const onScroll = () => {
      const y = window.scrollY
      if (Math.abs(y - last) < 8) return
      document.documentElement.toggleAttribute('data-scrolling-down', y > last && y > 80)
      last = y
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
}

/** Phones: a floating pill of the pages and the chat, and a round camera button beside it. */
function BottomNav() {
  const items = useNavItems()
  const { pathname } = useLocation()
  const { t } = useT()
  const { pick } = usePhotoSearch()
  const chat = useChatOpen()
  return (
    <div
      data-open={chat || undefined}
      className="float-away pointer-events-none fixed inset-x-0 bottom-0 z-40 flex items-center justify-between gap-3 px-4 pb-[max(env(safe-area-inset-bottom),14px)] md:hidden print:hidden"
    >
      <nav aria-label={t.nav.menu} className="pointer-events-auto flex gap-1 rounded-full bg-card/95 p-1.5 elev-bar backdrop-blur">
        {items.map((item) => {
          const active = item.match(pathname)
          return (
            <Link
              key={item.to}
              to={item.to}
              aria-label={item.label}
              aria-current={active ? 'page' : undefined}
              className={cn('grid size-11 place-items-center rounded-full transition', active ? 'bg-fill text-ink' : 'text-ink-2')}
            >
              <item.icon size={22} strokeWidth={active ? 2.4 : 2} />
            </Link>
          )
        })}
        <button
          type="button"
          onClick={() => setChatOpen((open) => !open)}
          aria-label={chat ? t.chat.close : t.chat.open}
          aria-expanded={chat}
          className={cn('grid size-11 place-items-center rounded-full transition', chat ? 'bg-ink text-on-ink' : 'text-ink-2')}
        >
          {chat ? <X size={22} /> : <MessageCircle size={22} strokeWidth={2} />}
        </button>
      </nav>
      <button
        type="button"
        onClick={pick}
        aria-label={t.search.byPhoto}
        className="pointer-events-auto grid size-16 place-items-center rounded-full bg-accent text-white elev-bar transition active:scale-95"
      >
        <Camera size={26} strokeWidth={2.2} />
      </button>
    </div>
  )
}

function Footer() {
  const { t } = useT()
  return (
    <footer className="mx-auto max-w-6xl px-5 pb-32 pt-16 text-[12px] leading-relaxed text-ink-3 md:px-8 md:pb-12 print:hidden">
      {t.footer}
    </footer>
  )
}

export function AppShell() {
  useScrollDirection()
  return (
    <PhotoSearchProvider>
      <TopBar />
      <main className="min-h-[70vh]">
        <Outlet />
      </main>
      <Footer />
      <BottomNav />
      <ChatBox />
      <ScrollRestoration />
    </PhotoSearchProvider>
  )
}
