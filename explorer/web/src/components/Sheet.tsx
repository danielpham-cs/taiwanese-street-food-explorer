// A dialog: a card in the middle of a wide screen, a sheet from the bottom on a phone. The browser's own
// <dialog> (showModal) keeps focus inside it, closes on Escape and puts the rest of the page behind it.
import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { cn } from '../lib/cn'

export function Sheet({ title, onClose, children, className, closeLabel }: {
  title: ReactNode
  onClose: () => void
  children: ReactNode
  className?: string
  closeLabel: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    dialog.showModal()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = overflow
      if (dialog.open) dialog.close()
    }
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose() // a click on the backdrop
      }}
      aria-labelledby="sheet-title"
      className={cn(
        'sheet m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-card bg-card p-0 text-ink elev-lift sm:m-auto sm:max-h-[86dvh] sm:w-[min(560px,calc(100vw-32px))] sm:rounded-card',
        className,
      )}
    >
      <div className="sticky top-0 z-10 flex items-center gap-3 bg-card px-5 pb-3 pt-4 md:px-6">
        <h2 id="sheet-title" className="min-w-0 flex-1 text-[20px] leading-tight">{title}</h2>
        <button type="button" onClick={onClose} aria-label={closeLabel} className="-mr-2 grid size-10 place-items-center rounded-full transition hover:bg-fill">
          <X size={20} />
        </button>
      </div>
      <div className="px-5 pb-[max(env(safe-area-inset-bottom),20px)] md:px-6 md:pb-6">{children}</div>
    </dialog>
  )
}
