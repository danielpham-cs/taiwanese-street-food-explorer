import * as Popover from '@radix-ui/react-popover'
import {
  BookMarked, Camera, ChartBar, ChartScatter, Ellipsis, MessageCircle, Moon, PenTool, Refrigerator, Salad, Search, Sun, UserRound, X,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, Outlet, ScrollRestoration, useLocation } from 'react-router'
import { useT, type Lang } from '../i18n'
import { cn } from '../lib/cn'
import { setInk, useInk } from '../lib/ink'
import { useMe } from '../lib/me'
import { useTheme } from '../lib/theme'
import { useToasts } from '../lib/toast'
import { ChatBox, setChatOpen, useChatOpen } from './ChatBox'
import { Logo } from './Logo'
import { PhotoSearchProvider, usePhotoSearch } from './PhotoSearch'

type NavItem = { to: string; label: string; icon: LucideIcon; match: (path: string) => boolean }

function useNavItems(): { main: NavItem[]; more: NavItem[] } {
  const { t } = useT()
  return {
    main: [
      { to: '/', label: t.nav.search, icon: Search, match: (p) => p === '/' || p.startsWith('/search') || p.startsWith('/dish/') },
      { to: '/fridge', label: t.nav.fridge, icon: Refrigerator, match: (p) => p.startsWith('/fridge') },
      { to: '/me', label: t.nav.me, icon: Salad, match: (p) => p.startsWith('/me') },
    ],
    more: [
      { to: '/passport', label: t.passport.title, icon: BookMarked, match: (p) => p.startsWith('/passport') },
      { to: '/eval', label: t.nav.eval, icon: ChartBar, match: (p) => p.startsWith('/eval') },
      { to: '/space', label: t.nav.space, icon: ChartScatter, match: (p) => p.startsWith('/space') },
    ],
  }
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

const round = 'grid size-9 place-items-center rounded-full transition'

function ThemeSwitch() {
  const { theme, setTheme } = useTheme()
  const { t } = useT()
  const dark = theme === 'dark'
  const label = dark ? t.theme.toLight : t.theme.toDark
  return (
    <button type="button" onClick={() => setTheme(dark ? 'light' : 'dark')} aria-label={label} title={label} className={cn(round, 'bg-fill text-ink-2 hover:text-ink')}>
      {dark ? <Sun size={17} strokeWidth={2.2} /> : <Moon size={17} strokeWidth={2.2} />}
    </button>
  )
}

/** 版畫模式: the photos drawn as engravings (lib/ink.ts). */
function InkSwitch() {
  const on = useInk()
  const { t } = useT()
  const label = on ? t.ink.toOff : t.ink.toOn
  return (
    <button type="button" onClick={() => setInk(!on)} aria-pressed={on} aria-label={label} title={label} className={cn(round, on ? 'seal' : 'bg-fill text-ink-2 hover:text-ink')}>
      <PenTool size={16} strokeWidth={2.2} />
    </button>
  )
}

function Account() {
  const { t } = useT()
  const me = useMe()
  const user = me.data?.user
  return (
    <Link
      to="/me"
      className="hidden h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold ring-1 ring-ink/45 transition hover:bg-card md:inline-flex"
      title={user ? t.account.open : t.account.login}
    >
      <UserRound size={15} />
      <span className="hidden max-w-[8em] truncate xl:inline">{user ? user.username : t.account.login}</span>
    </Link>
  )
}

function TopBar() {
  const { main, more } = useNavItems()
  const { pathname } = useLocation()
  const { t } = useT()
  return (
    <header className="sticky top-0 z-40 border-b border-ink/15 bg-canvas/85 backdrop-blur-xl print:hidden">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-5 md:h-[72px] md:px-8">
        <Link to="/" className="rounded-xl" aria-label={t.brand}>
          <Logo />
        </Link>
        <nav aria-label={t.nav.menu} className="ml-auto hidden items-center gap-0.5 rounded-full bg-card p-1 elev-card md:flex">
          {[...main, ...more].map((item) => {
            const active = item.match(pathname)
            return (
              <Link
                key={item.to}
                to={item.to}
                aria-current={active ? 'page' : undefined}
                aria-label={item.label}
                title={item.label}
                className={cn(
                  'flex h-10 items-center gap-2 rounded-full px-3 text-[14px] font-semibold transition xl:px-3.5',
                  active ? 'bg-ink text-on-ink' : 'text-ink-2 hover:bg-fill hover:text-ink',
                )}
              >
                <item.icon size={16} strokeWidth={2.2} />
                <span className="hidden xl:inline">{item.label}</span>
              </Link>
            )
          })}
        </nav>
        <div className="ml-auto flex items-center gap-1.5 sm:gap-2 md:ml-1">
          <InkSwitch />
          <ThemeSwitch />
          <LangSwitch />
          <Account />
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

/** Phones: a floating pill of the main pages, a 更多 for the rest, and the chat; a round camera button beside it. */
function BottomNav() {
  const { main, more } = useNavItems()
  const { pathname } = useLocation()
  const { t } = useT()
  const { pick } = usePhotoSearch()
  const chat = useChatOpen()
  const [open, setOpen] = useState(false)
  const inMore = more.some((item) => item.match(pathname))
  useEffect(() => setOpen(false), [pathname])
  const tab = 'grid size-11 place-items-center rounded-full transition'
  return (
    <div
      data-open={chat || open || undefined}
      className="float-away pointer-events-none fixed inset-x-0 bottom-0 z-40 flex items-center justify-between gap-3 px-4 pb-[max(env(safe-area-inset-bottom),14px)] md:hidden print:hidden"
    >
      <nav aria-label={t.nav.menu} className="pointer-events-auto flex gap-1 rounded-full bg-card/95 p-1.5 elev-bar backdrop-blur">
        {main.map((item) => {
          const active = item.match(pathname)
          return (
            <Link
              key={item.to}
              to={item.to}
              aria-label={item.label}
              aria-current={active ? 'page' : undefined}
              className={cn(tab, active ? 'bg-fill text-ink' : 'text-ink-2')}
            >
              <item.icon size={22} strokeWidth={active ? 2.4 : 2} />
            </Link>
          )
        })}
        <Popover.Root open={open} onOpenChange={setOpen}>
          <Popover.Trigger asChild>
            <button type="button" aria-label={t.nav.more} className={cn(tab, inMore || open ? 'bg-fill text-ink' : 'text-ink-2')}>
              <Ellipsis size={22} />
            </button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content side="top" align="center" sideOffset={10} collisionPadding={12} className="pop z-50 w-56 rounded-2xl bg-card p-1.5 text-ink elev-lift">
              {more.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={item.match(pathname) ? 'page' : undefined}
                  className={cn('flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-semibold', item.match(pathname) ? 'bg-fill' : 'hover:bg-fill')}
                >
                  <item.icon size={18} />
                  {item.label}
                </Link>
              ))}
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
        <button
          type="button"
          onClick={() => setChatOpen((o) => !o)}
          aria-label={chat ? t.chat.close : t.chat.open}
          aria-expanded={chat}
          className={cn(tab, chat ? 'bg-ink text-on-ink' : 'text-ink-2')}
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

/** Messages that come and go by themselves (lib/toast.ts), with a seal when a dish was stamped. */
function Toasts() {
  const toasts = useToasts()
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-28 z-[80] flex flex-col items-center gap-2 px-4 md:bottom-8">
      {toasts.map((item) => (
        <div key={item.id} className="toast flex items-center gap-3 rounded-full bg-card py-2 pl-2 pr-5 text-[14px] font-semibold elev-lift">
          {item.stamp ? <span className="stamp text-[12px]">{item.stamp}</span> : <span className="w-2" />}
          {item.text}
        </div>
      ))}
    </div>
  )
}

function Footer() {
  const { t } = useT()
  return (
    <footer className="mx-auto max-w-6xl px-5 pb-32 pt-16 text-[12px] leading-relaxed text-ink-3 md:px-8 md:pb-12 print:hidden">
      <div className="rule-dots mb-5" />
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
      <Toasts />
      <ScrollRestoration />
    </PhotoSearchProvider>
  )
}
