import { Camera, Search, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useT } from '../i18n'
import { cn } from '../lib/cn'

/** The one search field: words, a photo, or both. The camera button sends a photo at once. */
export function SearchBar({ query, photo, size = 'large', autoFocus, onSearch, onPhoto, onClearPhoto }: {
  query: string
  photo?: string // URL of the photo already in the search
  size?: 'large' | 'compact'
  autoFocus?: boolean
  onSearch: (q: string) => void
  onPhoto: (file: File) => void
  onClearPhoto?: () => void
}) {
  const { t } = useT()
  const [q, setQ] = useState(query)
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => {
    setQ(query)
  }, [query])
  const large = size === 'large'

  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault()
        if (q.trim() || photo) onSearch(q.trim())
      }}
      className={cn(
        'flex w-full items-center gap-1.5 rounded-full bg-card pl-5 pr-2 elev-bar ring-1 ring-transparent transition focus-within:ring-ink/10',
        large ? 'h-16 md:h-[72px] md:pl-6' : 'h-14',
      )}
    >
      <Search size={large ? 22 : 19} className="shrink-0 text-ink-3" aria-hidden="true" />
      {photo && (
        <span className="relative ml-1.5 shrink-0">
          <img src={photo} alt="" className={cn('rounded-full object-cover ring-2 ring-card', large ? 'size-10' : 'size-9')} />
          {onClearPhoto && (
            <button
              type="button"
              onClick={onClearPhoto}
              aria-label={t.search.removePhoto}
              className="absolute -right-1 -top-1 grid size-[18px] place-items-center rounded-full bg-ink text-on-ink"
            >
              <X size={11} strokeWidth={3} />
            </button>
          )}
        </span>
      )}
      <input
        value={q}
        onChange={(event) => setQ(event.target.value)}
        placeholder={t.search.placeholder}
        aria-label={t.search.label}
        enterKeyHint="search"
        autoFocus={autoFocus}
        className={cn(
          'min-w-0 flex-1 bg-transparent px-1.5 outline-none placeholder:text-ink-3',
          large ? 'text-[16px] md:text-[18px]' : 'text-[16px]',
        )}
      />
      <button
        type="button"
        onClick={() => file.current?.click()}
        aria-label={t.search.byPhoto}
        title={t.search.byPhoto}
        className="grid size-11 shrink-0 place-items-center rounded-full text-ink-2 transition hover:bg-fill hover:text-ink"
      >
        <Camera size={21} />
      </button>
      <button
        type="submit"
        className={cn(
          'shrink-0 rounded-full bg-ink font-semibold text-on-ink transition hover:opacity-90 active:scale-[0.97]',
          large ? 'h-12 px-5 md:h-14 md:px-8 md:text-[16px]' : 'h-10 px-5',
        )}
      >
        {t.search.button}
      </button>
      <input
        ref={file}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          const chosen = event.target.files?.[0]
          event.target.value = ''
          if (chosen) onPhoto(chosen)
        }}
      />
    </form>
  )
}
