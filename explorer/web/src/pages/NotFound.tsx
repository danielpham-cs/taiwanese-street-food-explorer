import { Link } from 'react-router'
import { useT } from '../i18n'
import { useTitle } from '../lib/title'

export function NotFoundPage() {
  const { t } = useT()
  useTitle(t.notFound.title)
  return (
    <div className="px-5 py-24 text-center">
      <h1 className="text-[26px] font-extrabold tracking-tight">{t.notFound.title}</h1>
      <Link to="/" className="mt-6 inline-flex h-11 items-center rounded-full bg-ink px-6 font-semibold text-on-ink">
        {t.notFound.back}
      </Link>
    </div>
  )
}
