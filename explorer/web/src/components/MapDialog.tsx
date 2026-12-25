import { X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { Name } from '../api'
import { useT } from '../i18n'

/** Google's map of the places that sell a dish, in a window over the page (the dish page, or the dish card above
 *  search results), so nobody has to leave the site:
 *  a search for the dish's Chinese name, which Google answers around where the visitor is. Google's embedded map
 *  needs no key and loads only while the window is open; its own link opens the search in Google Maps, for
 *  directions. */
export function MapDialog({ dish, open, onClose }: { dish: Name; open: boolean; onClose: () => void }) {
  const { t, name, lang } = useT()
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const element = dialog.current
    if (!element) return
    if (open && !element.open) element.showModal()
    if (!open && element.open) element.close()
    // the page behind stays where it is while the map is open
    document.documentElement.style.overflow = open ? 'hidden' : ''
    return () => {
      document.documentElement.style.overflow = ''
    }
  }, [open])

  const title = t.dish.mapTitle(name(dish))
  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      // a click on the dimmed page around the window closes it
      onClick={(event) => event.target === dialog.current && onClose()}
      aria-label={title}
      className="m-auto w-[min(960px,calc(100vw-24px))] max-w-none overflow-hidden rounded-card bg-card p-0 text-ink elev-lift"
    >
      <div className="flex items-center justify-between gap-4 py-3 pl-5 pr-3">
        <div className="min-w-0">
          <h2 className="truncate text-[19px] font-extrabold tracking-tight">{title}</h2>
          <p className="truncate text-[13px] text-ink-2">{t.dish.mapNote(dish.zh)}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t.dish.close}
          className="grid size-10 shrink-0 place-items-center rounded-full text-ink-2 transition hover:bg-fill hover:text-ink"
        >
          <X size={20} />
        </button>
      </div>
      {open && (
        <iframe
          title={title}
          src={`https://maps.google.com/maps?q=${encodeURIComponent(dish.zh)}&output=embed&hl=${lang === 'en' ? 'en' : 'zh-TW'}`}
          className="block h-[min(600px,68vh)] w-full border-0 bg-fill"
          referrerPolicy="no-referrer-when-downgrade"
          allowFullScreen
        />
      )}
    </dialog>
  )
}
