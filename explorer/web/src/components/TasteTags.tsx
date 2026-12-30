// A dish's taste and texture, as others describe it: one chip per tag, the sentence and its source on tap.
import * as Popover from '@radix-ui/react-popover'
import { Quote } from 'lucide-react'
import type { Taste } from '../api'
import { useT } from '../i18n'

export function TasteTags({ tastes }: { tastes: Taste[] }) {
  const { t, name } = useT()
  return (
    <div className="mt-4">
      <p className="text-[13px] font-semibold text-ink-2">{t.dish.taste}</p>
      <ul className="mt-2 flex flex-wrap gap-2">
        {tastes.map((taste) => (
          <li key={taste.tag}>
            <Popover.Root>
              <Popover.Trigger asChild>
                <button
                  type="button"
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-card px-3.5 text-[14px] font-semibold text-ink ring-1 ring-ink/45 transition hover:ring-ink-3"
                >
                  <Quote size={13} strokeWidth={2.6} className="text-accent" aria-hidden="true" />
                  {t.tastes[taste.tag] ?? taste.tag}
                </button>
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Content
                  side="bottom"
                  align="start"
                  sideOffset={8}
                  collisionPadding={16}
                  className="pop z-50 w-[320px] rounded-2xl bg-card p-4 text-ink elev-lift"
                >
                  <p className="text-[14px] leading-relaxed">「{taste.quote}」</p>
                  <a href={taste.url} target="_blank" rel="noreferrer" className="mt-2 block text-[12px] font-semibold text-ink-2 underline-offset-2 hover:text-ink hover:underline">
                    {t.dish.tasteFrom(name(taste.source))}
                  </a>
                  <Popover.Arrow className="fill-card" />
                </Popover.Content>
              </Popover.Portal>
            </Popover.Root>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[12px] leading-snug text-ink-3">{t.dish.tasteNote}</p>
    </div>
  )
}
