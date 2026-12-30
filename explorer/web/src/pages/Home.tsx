import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Camera, Dices, Heart, Refrigerator, ScanSearch } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { api } from '../api'
import { Booklet, Bowl, FortuneTube, Lanterns } from '../components/art'
import { DishBrowser } from '../components/DishBrowser'
import { Fortune } from '../components/Fortune'
import { Photo } from '../components/Photo'
import { usePhotoSearch } from '../components/PhotoSearch'
import { SearchBar } from '../components/SearchBar'
import { useT } from '../i18n'
import { useSaved } from '../lib/saved'
import { searchHref } from '../lib/search-state'
import { useTitle } from '../lib/title'
import emblem from '../assets/logo-hero.webp'
import { Ornament } from '../components/Ornament'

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
        <h3 className="font-display mt-5 text-[22px] leading-[1.15] md:text-[26px]">{t.home.photoTitle}</h3>
        <p className="mt-2.5 text-[14px] leading-relaxed text-ink-2">{t.home.photoBody}</p>
        <span className="mt-auto inline-flex h-11 w-fit items-center gap-2 rounded-full bg-ink px-5 pt-px text-[14px] font-semibold text-on-ink">
          <Camera size={17} />
          {t.home.photoCta}
        </span>
      </div>
      {photo && (
        <div className="absolute -right-5 top-1/2 aspect-[4/5] h-[84%] max-w-[40%] -translate-y-1/2 rotate-[5deg] rounded-[26px] bg-card p-[6px] elev-lift transition duration-500 group-hover:rotate-[2deg] md:-right-3">
          <div className="framed size-full overflow-hidden rounded-[20px]">
            <Photo src={photo} sizes="320px" eager />
            <ScanFrame />
          </div>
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
        <h3 className="font-display mt-5 text-[22px] leading-[1.15] md:text-[26px]">{t.home.fridgeTitle}</h3>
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

/** A card with a line drawing on its right: the diary, the fortune sticks, the passport. */
function ArtCard({ to, onClick, art, title, body, cta }: { to?: string; onClick?: () => void; art: ReactNode; title: string; body: string; cta: string }) {
  const inner = (
    <>
      <span className="relative z-10 flex min-w-0 flex-1 flex-col">
        <span className="font-display text-[21px] leading-tight">{title}</span>
        <span className="mt-2 text-[14px] leading-relaxed text-ink-2">{body}</span>
        <span className="mt-auto inline-flex items-center gap-1.5 pt-4 text-[14px] font-semibold">
          {cta}
          <ArrowRight size={15} className="transition group-hover:translate-x-0.5" />
        </span>
      </span>
      <span className="w-[38%] max-w-[150px] shrink-0 self-center transition duration-500 group-hover:-rotate-2">{art}</span>
    </>
  )
  const className = 'group flex min-h-[190px] gap-3 rounded-card bg-card p-6 text-left elev-card transition-shadow hover:elev-lift'
  return to ? <Link to={to} className={className}>{inner}</Link> : <button type="button" onClick={onClick} className={className}>{inner}</button>
}

export function HomePage() {
  const { t, lang } = useT()
  useTitle()
  const navigate = useNavigate()
  const { search } = usePhotoSearch()
  const meta = useQuery({ queryKey: ['meta'], queryFn: api.meta, staleTime: Infinity })
  const data = meta.data
  const showcase = data?.dishes.find((d) => d.id === 'oyster-omelette')
  const savedIds = useSaved()
  const saved = savedIds.map((id) => data?.dishes.find((d) => d.id === id)).filter((d) => d !== undefined)
  const [fortune, setFortune] = useState(false)

  return (
    <div>
      <div className="relative">
      <Lanterns className="pointer-events-none pt-1" />
      <section className="relative mx-auto max-w-3xl px-5 pb-2 pt-3 text-center md:pt-5">
        <img src={emblem} alt="" width={160} height={160} className="mx-auto mb-5 size-[112px] rounded-full elev-card md:mb-7 md:size-[148px]" />
        <h1 className="text-[42px] font-extrabold leading-[1.05] tracking-tight md:text-[68px]">
          {t.hero.title}
        </h1>
        <Ornament center className="mt-4 md:mt-5" />
        <p className="mx-auto mt-3.5 max-w-xl text-balance text-[16px] leading-relaxed text-ink-2 md:mt-5 md:text-[18px]">
          {t.hero.sub(data?.dishes.length ?? 74, data?.recipes ?? 447)}
        </p>
        <div className="mt-8 md:mt-10">
          <SearchBar query="" onSearch={(q) => navigate(searchHref({ q }))} onPhoto={(file) => void search(file)} />
        </div>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={() => setFortune(true)}
            title={t.home.tonightHint}
            className="inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-[14px] font-semibold text-on-ink transition hover:opacity-90"
          >
            <Dices size={16} />
            {t.home.tonight}
          </button>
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

      </div>

      <section className="mx-auto mt-12 grid max-w-6xl gap-4 px-5 md:mt-16 md:grid-cols-2 md:gap-5 md:px-8">
        <PhotoFeature photo={showcase?.photo} />
        <FridgeFeature />
      </section>
      <section className="mx-auto mt-4 grid max-w-6xl gap-4 px-5 md:mt-5 md:grid-cols-3 md:gap-5 md:px-8">
        <ArtCard to="/me" art={<Bowl />} title={t.home2.diaryTitle} body={t.home2.diaryBody} cta={t.home2.diaryCta} />
        <ArtCard onClick={() => setFortune(true)} art={<FortuneTube className="mx-auto w-[80%]" />} title={t.home2.fortuneTitle} body={t.home2.fortuneBody} cta={t.home2.fortuneCta} />
        <ArtCard to="/passport" art={<Booklet />} title={t.home2.passportTitle} body={t.home2.passportBody} cta={t.home2.passportCta} />
      </section>

      {saved.length > 0 && (
        <section className="mx-auto mt-14 max-w-6xl px-5 md:px-8">
          <h2 className="flex items-center gap-2 text-[24px] font-extrabold tracking-tight">
            <Heart size={20} className="fill-accent text-accent" />
            {t.home.saved}
          </h2>
          <Ornament className="mt-2" />
          <p className="mt-1.5 text-[13px] text-ink-3">{t.home.savedSub}</p>
          <div className="no-scrollbar -mx-5 mt-4 flex gap-3 overflow-x-auto px-5 pb-2 md:mx-0 md:grid md:grid-cols-5 md:overflow-visible md:px-0">
            {saved.map((dish) => (
              <Link key={dish.id} to={`/dish/${dish.id}`} className="group w-[40vw] max-w-[180px] shrink-0 md:w-auto md:max-w-none">
                <span className="block rounded-[calc(var(--radius-tile)+5px)] photo-card transition-shadow group-hover:elev-lift">
                  <span className="framed block aspect-square overflow-hidden rounded-tile bg-fill">
                    <Photo src={dish.photo} alt="" sizes="180px" className="transition-transform duration-700 group-hover:scale-[1.04]" />
                  </span>
                </span>
                <span className="mt-2 block truncate text-[15px] font-bold">{lang === 'en' ? dish.en : dish.zh}</span>
                <span className="block text-[13px] text-ink-2 tabular">{t.results.kcal(dish.kcal)}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {data && <DishBrowser dishes={data.dishes} />}
      {fortune && <Fortune onClose={() => setFortune(false)} />}
    </div>
  )
}
