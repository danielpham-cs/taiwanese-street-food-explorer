// Save, share and print, for a dish page. Saved dishes stay in this browser (lib/saved.ts).
import { Check, Heart, Printer, Share2 } from 'lucide-react'
import { useState } from 'react'
import { useT } from '../i18n'
import { cn } from '../lib/cn'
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

export function DishActions({ id, title }: { id: string; title: string }) {
  const { t } = useT()
  const saved = useSaved().includes(id)
  const [copied, setCopied] = useState(false)
  return (
    <div className="mt-4 flex flex-wrap gap-2 print:hidden">
      <button
        type="button"
        onClick={() => toggleSaved(id)}
        aria-pressed={saved}
        className={cn(button, saved ? 'bg-accent-soft text-ink' : 'bg-card text-ink-2 ring-1 ring-line hover:text-ink')}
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
        className={cn(button, 'bg-card text-ink-2 ring-1 ring-line hover:text-ink')}
      >
        {copied ? <Check size={16} className="text-accent" /> : <Share2 size={16} />}
        {copied ? t.actions.copied : t.actions.share}
      </button>
      <button type="button" onClick={() => window.print()} className={cn(button, 'bg-card text-ink-2 ring-1 ring-line hover:text-ink')}>
        <Printer size={16} />
        {t.actions.print}
      </button>
    </div>
  )
}
