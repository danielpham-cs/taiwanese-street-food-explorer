// Searching by photo from anywhere: the camera buttons, dropping a photo on the page, or pasting one.
import { ImageUp } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { useT } from '../i18n'
import { cn } from '../lib/cn'
import { fromParams, searchHref, type SearchState } from '../lib/search-state'
import { addUpload, shrink } from '../lib/uploads'

type PhotoSearchValue = {
  /** opens the file picker; the chosen photo is searched at once */
  pick: () => void
  search: (file: Blob) => Promise<void>
}

const PhotoSearchContext = createContext<PhotoSearchValue | null>(null)

/** On the results page a new photo keeps the words and filters already there; elsewhere it searches alone. */
function currentSearch(): Partial<SearchState> {
  if (location.pathname !== '/search') return {}
  const { q, filters } = fromParams(new URLSearchParams(location.search))
  return { q, filters }
}

const isImage = (file: File) => file.type.startsWith('image/') || /\.(heic|heif)$/i.test(file.name)

export function PhotoSearchProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const { t } = useT()
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  const search = useCallback(async (file: Blob) => {
    const id = addUpload(await shrink(file))
    navigate(searchHref({ ...currentSearch(), upload: id }))
  }, [navigate])

  useEffect(() => {
    let depth = 0
    const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes('Files')
    const enter = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      depth += 1
      setDragging(true)
    }
    const over = (event: DragEvent) => { if (hasFiles(event)) event.preventDefault() }
    const leave = (event: DragEvent) => {
      if (!hasFiles(event)) return
      depth = Math.max(0, depth - 1)
      if (!depth) setDragging(false)
    }
    const drop = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      depth = 0
      setDragging(false)
      const file = Array.from(event.dataTransfer?.files ?? []).find(isImage)
      if (file) void search(file)
    }
    const paste = (event: ClipboardEvent) => {
      const item = Array.from(event.clipboardData?.items ?? []).find((i) => i.type.startsWith('image/'))
      const file = item?.getAsFile()
      if (file) {
        event.preventDefault()
        void search(file)
      }
    }
    window.addEventListener('dragenter', enter)
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    window.addEventListener('paste', paste)
    return () => {
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
      window.removeEventListener('paste', paste)
    }
  }, [search])

  const value = useMemo<PhotoSearchValue>(() => ({ pick: () => input.current?.click(), search }), [search])

  return (
    <PhotoSearchContext.Provider value={value}>
      {children}
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) void search(file)
        }}
      />
      <div
        aria-hidden={!dragging}
        className={cn(
          'pointer-events-none fixed inset-0 z-[60] grid place-items-center bg-canvas/80 p-6 backdrop-blur-md transition duration-150',
          dragging ? 'visible opacity-100' : 'invisible opacity-0',
        )}
      >
        <div
          className={cn(
            'flex w-full max-w-xl flex-col items-center rounded-card border-2 border-dashed border-ink/20 bg-card px-8 py-14 text-center elev-lift transition duration-200',
            dragging ? 'scale-100' : 'scale-95',
          )}
        >
          <span className="grid size-16 place-items-center rounded-full bg-accent text-white">
            <ImageUp size={28} />
          </span>
          <p className="mt-5 text-2xl font-extrabold tracking-tight">{t.photo.dropTitle}</p>
          <p className="mt-2 text-ink-2">{t.photo.dropBody}</p>
        </div>
      </div>
    </PhotoSearchContext.Provider>
  )
}

export function usePhotoSearch(): PhotoSearchValue {
  const value = useContext(PhotoSearchContext)
  if (!value) throw new Error('usePhotoSearch outside PhotoSearchProvider')
  return value
}
