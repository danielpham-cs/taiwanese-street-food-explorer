import { useEffect, useRef, useState } from 'react'
import { photoSrcSet } from '../api'
import { cn } from '../lib/cn'

/** A recipe photo that fades in once loaded, at the width the layout needs. `src` is the server's /photos/… URL;
 *  `raw` skips the size variants (for an uploaded photo's blob: URL). */
export function Photo({ src, alt = '', sizes = '(min-width: 640px) 320px, 112px', className, eager, raw }: {
  src: string
  alt?: string
  sizes?: string
  className?: string
  eager?: boolean
  raw?: boolean
}) {
  const ref = useRef<HTMLImageElement>(null)
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    setLoaded(Boolean(ref.current?.complete && ref.current.naturalWidth))
  }, [src])
  return (
    <img
      ref={ref}
      src={raw ? src : `${src}?w=320`}
      srcSet={raw ? undefined : photoSrcSet(src)}
      sizes={raw ? undefined : sizes}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onLoad={() => setLoaded(true)}
      className={cn('size-full object-cover transition-opacity duration-500', loaded ? 'opacity-100' : 'opacity-0', className)}
    />
  )
}
