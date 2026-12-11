import { RotateCcw, TriangleAlert } from 'lucide-react'
import { useRouteError } from 'react-router'
import { useT } from '../i18n'
import { Logo } from './Logo'

/** Shown instead of a blank page when something breaks: what to do next, and the details for a bug report. */
export function ErrorPage() {
  const error = useRouteError()
  const { t } = useT()
  const detail = error instanceof Error ? `${error.message}\n\n${error.stack ?? ''}` : String(error)
  return (
    <div className="min-h-screen px-5 py-6 md:px-8">
      <a href="/" className="inline-block rounded-xl"><Logo /></a>
      <div className="mx-auto mt-16 flex max-w-xl flex-col items-center rounded-card bg-card px-8 py-14 text-center elev-card">
        <span className="grid size-14 place-items-center rounded-full bg-accent-soft text-accent-ink">
          <TriangleAlert size={26} />
        </span>
        <h1 className="mt-5 text-[26px] font-extrabold tracking-tight">{t.error.title}</h1>
        <p className="mt-2 max-w-sm text-balance text-[15px] leading-relaxed text-ink-2">{t.error.body}</p>
        <div className="mt-7 flex flex-wrap justify-center gap-2.5">
          <button
            type="button"
            onClick={() => location.reload()}
            className="inline-flex h-11 items-center gap-2 rounded-full bg-ink px-5 font-semibold text-on-ink"
          >
            <RotateCcw size={16} />
            {t.error.reload}
          </button>
          <a href="/" className="inline-flex h-11 items-center rounded-full bg-fill px-5 font-semibold">{t.error.home}</a>
        </div>
        <details className="mt-8 w-full text-left">
          <summary className="cursor-pointer text-[13px] font-semibold text-ink-3">{t.error.details}</summary>
          <pre className="mt-3 max-h-64 overflow-auto rounded-xl bg-fill p-3 text-[11px] leading-snug whitespace-pre-wrap text-ink-2">{detail}</pre>
        </details>
      </div>
    </div>
  )
}
