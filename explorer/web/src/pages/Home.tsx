import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Camera, Refrigerator, ScanSearch } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { api } from '../api'
import { DishBrowser } from '../components/DishBrowser'
import { Photo } from '../components/Photo'
import { usePhotoSearch } from '../components/PhotoSearch'
import { SearchBar } from '../components/SearchBar'
import { useT } from '../i18n'
import { searchHref } from '../lib/search-state'
import { useTitle } from '../lib/title'

/** Corner brackets, as in a camera's scan frame. */
function ScanFrame() {
  const corner = 'absolute size-7 border-white/95'
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-4">
      <span className={`${corner} left-0 top-0 rounded-tl-xl border-l-[3px] border-t-[3px]`} />
      <span className={`${corner} right-0 top-0 rounded-tr-xl border-r-[3px] border-t-[3px]`} />
      <span className={`${corner} bottom-0 left-0 rounded-bl-xl border-b-[3px] border-l-[3px]`} />
      <span className={`${corner} bottom-0 right-0 rounded-br-xl border-b-[3px] border-r-[3px]`} />
    </span>
  )
}

function PhotoFeature({ photo }: { photo?: string }) {
  const { t } = useT()
  const { pick } = usePhotoSearch()
  return (
    <button
      type="button"
      onClick={pick}
      className="group relative flex min-h-[260px] overflow-hidden rounded-card bg-card p-6 text-left elev-card transition-shadow hover:elev-lift md:p-8"
    >
      <div className="relative z-10 flex max-w-[56%] flex-col">
        <span className="grid size-11 place-items-center rounded-full bg-accent text-white">
          <ScanSearch size={21} strokeWidth={2.2} />
        </span>
        <h3 className="mt-5 text-[22px] font-extrabold leading-[1.15] tracking-tight md:text-[26px]">{t.home.photoTitle}</h3>
        <p className="mt-2.5 text-[14px] leading-relaxed text-ink-2">{t.home.photoBody}</p>
        <span className="mt-auto inline-flex h-11 w-fit items-center gap-2 rounded-full bg-ink px-5 pt-px text-[14px] font-semibold text-on-ink">
          <Camera size={17} />
          {t.home.photoCta}
        </span>
      </div>
      {photo && (
        <div className="absolute -right-5 top-1/2 aspect-[4/5] h-[84%] -translate-y-1/2 rotate-[5deg] overflow-hidden rounded-[26px] elev-lift transition duration-500 group-hover:rotate-[2deg] md:-right-3">
          <Photo src={photo} sizes="320px" eager />
          <ScanFrame />
        </div>
      )}
    </button>
  )
}

function FridgeFeature() {
  const { t } = useT()
  const tilt = ['-rotate-3', 'rotate-2', '-rotate-1', 'rotate-3', '-rotate-2']
  return (
    <Link
      to="/fridge"
      className="group relative flex min-h-[260px] overflow-hidden rounded-card bg-card p-6 elev-card transition-shadow hover:elev-lift md:p-8"
    >
      <div className="relative z-10 flex max-w-[56%] flex-col">
        <span className="grid size-11 place-items-center rounded-full bg-ink text-on-ink">
          <Refrigerator size={21} strokeWidth={2.2} />
        </span>
        <h3 className="mt-5 text-[22px] font-extrabold leading-[1.15] tracking-tight md:text-[26px]">{t.home.fridgeTitle}</h3>
        <p className="mt-2.5 text-[14px] leading-relaxed text-ink-2">{t.home.fridgeBody}</p>
        <span className="mt-auto inline-flex h-11 w-fit items-center gap-2 rounded-full bg-fill px-5 pt-px text-[14px] font-semibold transition group-hover:bg-fill-2">
          {t.home.fridgeCta}
          <ArrowRight size={16} />
        </span>
      </div>
      <div aria-hidden="true" className="absolute right-5 top-1/2 flex w-[40%] -translate-y-1/2 flex-col items-end gap-2.5 md:right-8">
        {t.home.fridgeSample.map((item, i) => (
          <span
            key={item}
            className={`${tilt[i % tilt.length]} rounded-full bg-canvas px-4 py-2 text-[14px] font-semibold whitespace-nowrap transition duration-500 group-hover:rotate-0`}
          >
            {item}
          </span>
        ))}
      </div>
    </Link>
  )
}

export function HomePage() {
  const { t } = useT()
  useTitle()
  const navigate = useNavigate()
  const { search } = usePhotoSearch()
  const meta = useQuery({ queryKey: ['meta'], queryFn: api.meta, staleTime: Infinity })
  const data = meta.data
  const showcase = data?.dishes.find((d) => d.id === 'oyster-omelette')

  return (
    <div>
      <section className="mx-auto max-w-3xl px-5 pb-2 pt-10 text-center md:pt-20">
        <h1 className="text-[42px] font-extrabold leading-[1.05] tracking-tight md:text-[68px]">
          {t.hero.title}
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-balance text-[16px] leading-relaxed text-ink-2 md:mt-5 md:text-[18px]">
          {t.hero.sub(data?.dishes.length ?? 52, data?.recipes ?? 303)}
        </p>
        <div className="mt-8 md:mt-10">
          <SearchBar query="" onSearch={(q) => navigate(searchHref({ q }))} onPhoto={(file) => void search(file)} />
        </div>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {t.suggestions.map(([label, q]) => (
            <Link
              key={label}
              to={searchHref({ q })}
              className="rounded-full bg-card px-4 py-2 text-[14px] font-medium text-ink-2 elev-card transition hover:text-ink"
            >
              {label}
            </Link>
          ))}
        </div>
      </section>

      <section className="mx-auto mt-12 grid max-w-6xl gap-4 px-5 md:mt-16 md:grid-cols-2 md:gap-5 md:px-8">
        <PhotoFeature photo={showcase?.photo} />
        <FridgeFeature />
      </section>

      {data && <DishBrowser dishes={data.dishes} />}
    </div>
  )
}
