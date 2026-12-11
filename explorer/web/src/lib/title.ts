import { useEffect } from 'react'
import { useT } from '../i18n'

/** Sets the browser tab's title for the page, in the reader's language. */
export function useTitle(page?: string) {
  const { t } = useT()
  useEffect(() => {
    document.title = t.pageTitle(page)
  }, [t, page])
}
