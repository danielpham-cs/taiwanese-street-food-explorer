// Where to eat the dish: a Google Maps search for it, in a city or near the person. The map is only loaded when
// asked for, since it sends the search to Google; the site holds no shop data of its own.
import { ArrowUpRight, LocateFixed, MapPin } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { useT } from '../i18n'
import { cn } from '../lib/cn'
import { Ornament } from './Ornament'

const CITIES = ['tainan', 'taipei', 'taichung', 'kaohsiung'] as const
type City = (typeof CITIES)[number]

export function DishMap({ zh }: { zh: string }) {
  const { t, lang } = useT()
  const [city, setCity] = useState<City>('tainan')
  const [shown, setShown] = useState(false)
  const query = `${t.map.cityZh[city]} ${zh}`
  const embed = `https://maps.google.com/maps?q=${encodeURIComponent(query)}&hl=${lang === 'en' ? 'en' : 'zh-TW'}&z=13&output=embed`
  const open = (q: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`
  // the search page's dish card links here as /dish/<id>#map
  const { hash } = useLocation()
  const section = useRef<HTMLElement>(null)
  useEffect(() => {
    if (hash === '#map') section.current?.scrollIntoView({ block: 'start' })
  }, [hash])

  return (
    <section ref={section} id="map" aria-labelledby="map-title" className="mt-14 scroll-mt-24 print:hidden md:mt-20">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="map-title" className="text-[24px] font-extrabold leading-tight tracking-tight md:text-[28px]">{t.map.title}</h2>
          <Ornament className="mt-2" />
          <p className="mt-1.5 text-[14px] text-ink-2">{t.map.sub}</p>
        </div>
        <a
          href={open(zh)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-11 items-center gap-2 rounded-full bg-card px-5 text-[14px] font-semibold elev-card transition hover:elev-lift"
        >
          <LocateFixed size={17} />
          {t.map.nearMe}
          <ArrowUpRight size={15} className="text-ink-3" />
        </a>
      </div>
      <div role="group" aria-label={t.map.city} className="mb-3 flex flex-wrap gap-2">
        {CITIES.map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => setCity(value)}
            aria-pressed={city === value}
            className={cn(
              'h-9 rounded-full px-4 text-[13px] font-semibold transition',
              city === value ? 'seal' : 'bg-card text-ink-2 ring-1 ring-ink/45 hover:text-ink',
            )}
          >
            {t.map.cities[value]}
          </button>
        ))}
      </div>
      <div className="overflow-hidden rounded-card bg-card elev-card">
        {shown ? (
          <iframe
            key={query}
            title={t.map.frameTitle(query)}
            src={embed}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            className="block h-[480px] w-full border-0 md:h-[640px]"
          />
        ) : (
          <div className="flex h-[300px] flex-col items-center justify-center gap-3 px-6 text-center md:h-[360px]">
            <MapPin size={26} className="text-accent" />
            <button
              type="button"
              onClick={() => setShown(true)}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-ink px-5 text-[14px] font-semibold text-on-ink"
            >
              {t.map.show(t.map.cities[city])}
            </button>
            <p className="max-w-md text-[12px] leading-snug text-ink-3">{t.map.privacy}</p>
          </div>
        )}
      </div>
      <p className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[12px] text-ink-3">
        <span>{t.map.note}</span>
        <a href={open(query)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold hover:text-ink">
          {t.map.openInMaps}
          <ArrowUpRight size={13} />
        </a>
      </p>
    </section>
  )
}
