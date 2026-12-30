// Save and share, for a dish page (printing is the recipe's own button). Saved dishes stay in this browser (lib/saved.ts).
import { Check, Heart, NotebookPen, Share2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { useT } from '../i18n'
import { cn } from '../lib/cn'
import { today, useMe, useMeals } from '../lib/me'
import { toast } from '../lib/toast'
import { toggleSaved, useSaved } from '../lib/saved'

/** The system share sheet where there is one (phones), else the link copied. True when it was copied. */
export async function share(title: string, text: string, url?: string): Promise<boolean> {
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url })
      return false
    } catch (error) {
      if ((error as Error).name === 'AbortError') return false
    }
  }
  await navigator.clipboard.writeText(url ? `${text}\n${url}` : text)
  return true
}

const button = 'inline-flex h-10 items-center gap-2 rounded-full px-4 text-[14px] font-semibold transition'

/** 我吃了這道: the dish, one serving, in today's diary; or the way to log in. */
function LogMeal({ id, title }: { id: string; title: string }) {
  const { t } = useT()
  const me = useMe()
  const { add } = useMeals()
  const [done, setDone] = useState(false)
  if (!me.data?.user) {
    return (
      <Link to="/me" className={cn(button, 'bg-card text-ink-2 ring-1 ring-ink/45 hover:text-ink')}>
        <NotebookPen size={16} />
        {t.me.logThis}
      </Link>
    )
  }
  return (
    <button
      type="button"
      disabled={add.isPending || done}
      onClick={() => add.mutate({ day: today(), dish: id, portion: 1 }, {
        onSuccess: (result) => {
          setDone(true)
          toast(result.new_stamp ? t.me.stamped(title) : t.me.logged, result.new_stamp ? title : undefined)
        },
      })}
      className={cn(button, done ? 'seal' : 'bg-ink text-on-ink hover:opacity-90')}
    >
      {done ? <Check size={16} /> : <NotebookPen size={16} />}
      {done ? t.me.logged : t.me.logThis}
    </button>
  )
}

export function DishActions({ id, title }: { id: string; title: string }) {
  const { t } = useT()
  const saved = useSaved().includes(id)
  const [copied, setCopied] = useState(false)
  return (
    <div className="mt-4 flex flex-wrap gap-2 print:hidden">
      <LogMeal id={id} title={title} />
      <button
        type="button"
        onClick={() => toggleSaved(id)}
        aria-pressed={saved}
        className={cn(button, saved ? 'bg-accent-soft text-ink' : 'bg-card text-ink-2 ring-1 ring-ink/45 hover:text-ink')}
      >
        <Heart size={16} className={cn(saved && 'fill-accent text-accent')} />
        {saved ? t.actions.saved : t.actions.save}
      </button>
      <button
        type="button"
        onClick={async () => {
          if (await share(title, title, window.location.href)) {
            setCopied(true)
            setTimeout(() => setCopied(false), 2000)
          }
        }}
        className={cn(button, 'bg-card text-ink-2 ring-1 ring-ink/45 hover:text-ink')}
      >
        {copied ? <Check size={16} className="text-accent" /> : <Share2 size={16} />}
        {copied ? t.actions.copied : t.actions.share}
      </button>
    </div>
  )
}
