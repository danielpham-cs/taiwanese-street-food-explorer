// The embedding map: every recipe photo and recipe text as a point, placed with t-SNE (dataset/scripts/space.py,
// served by /api/space), in 3-D (components/Space3D.tsx) or flat (below). Photos and texts fall in two separate
// regions (the modality gap) and dishes cluster. Pointing at a point marks its whole dish and joins each photo to
// its own text.
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, RotateCcw } from 'lucide-react'
import { useMemo, useRef, useState, type PointerEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { api, type Space } from '../api'
import { Ornament } from '../components/Ornament'
import { PointTip } from '../components/PointTip'
import { Segmented } from '../components/Segmented'
import { Space3D, type Show } from '../components/Space3D'
import { useT } from '../i18n'
import { cn } from '../lib/cn'
import { useTitle } from '../lib/title'

type Kind = 'photo' | 'text'
type Point = { i: number; kind: Kind; x: number; y: number }

const W = 1000
const H = 620
const PAD = 16
const HIT = 24 // px on screen: the pointer only has to be this close to a dot

function Legend({ solid }: { solid: boolean }) {
  const { t } = useT()
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-ink-2">
      <span className="inline-flex items-center gap-2">
        {solid
          // in 3-D a photo is the photo itself inside a ring of the photo colour
          ? <svg width="14" height="14" aria-hidden><rect x="1.25" y="1.25" width="11.5" height="11.5" rx="3.5" fill="var(--color-fill-2)" stroke="var(--color-series-1)" strokeWidth="2.5" /></svg>
          : <svg width="12" height="12" aria-hidden><circle cx="6" cy="6" r="5" fill="var(--color-series-1)" /></svg>}
        {t.space.photo}
      </span>
      <span className="inline-flex items-center gap-2">
        <svg width="12" height="12" aria-hidden><rect x="1" y="1" width="10" height="10" rx="1.5" fill="var(--color-series-2)" /></svg>
        {t.space.text}
      </span>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-tile bg-card p-5 elev-card">
      <p className="text-[13px] text-ink-2">{label}</p>
      <p className="mt-1 text-[32px] font-extrabold leading-none tracking-tight">{value.toFixed(3)}</p>
    </div>
  )
}

function SpaceMap({ space, model, show, marked }: { space: Space; model: string; show: Show; marked: string | null }) {
  const { t } = useT()
  const navigate = useNavigate()
  const svg = useRef<SVGSVGElement>(null)
  const [hover, setHover] = useState<Point | null>(null)
  const layout = space.models[model]

  const points = useMemo(() => {
    const at = (p: [number, number]) => [PAD + p[0] * (W - 2 * PAD), PAD + (1 - p[1]) * (H - 2 * PAD)] as const
    const out: Point[] = []
    if (show !== 'texts') layout.photo.forEach((p, i) => { const [x, y] = at(p); out.push({ i, kind: 'photo', x, y }) })
    if (show !== 'photos') layout.text.forEach((p, i) => { const [x, y] = at(p); out.push({ i, kind: 'text', x, y }) })
    return out
  }, [layout, show])

  const active = hover ? space.recipes[hover.i].dish : marked
  const members = useMemo(
    () => (active ? space.recipes.flatMap((r, i) => (r.dish === active ? [i] : [])) : []),
    [active, space.recipes],
  )

  // the nearest dot within HIT screen pixels, so nobody has to land on an 8 px target
  const onMove = (event: PointerEvent<SVGSVGElement>) => {
    const box = svg.current?.getBoundingClientRect()
    if (!box) return
    const scale = W / box.width
    const x = (event.clientX - box.left) * scale
    const y = (event.clientY - box.top) * scale
    let best: Point | null = null
    let bestD = (HIT * scale) ** 2
    for (const p of points) {
      const d = (p.x - x) ** 2 + (p.y - y) ** 2
      if (d < bestD) { bestD = d; best = p }
    }
    setHover(best)
  }

  const pos = (i: number, kind: Kind) => {
    const p = layout[kind][i]
    return [PAD + p[0] * (W - 2 * PAD), PAD + (1 - p[1]) * (H - 2 * PAD)] as const
  }
  const recipe = hover ? space.recipes[hover.i] : null

  return (
    <div className="relative">
      <svg
        ref={svg}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={t.space.chartLabel(layout.label)}
        className={cn('block h-auto w-full touch-none select-none', hover && 'cursor-pointer')}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
        onClick={() => recipe && navigate(`/dish/${recipe.dish}?r=${recipe.id}`)}
      >
        <g opacity={active ? 0.16 : 1}>
          {points.map((p) => (p.kind === 'photo'
            ? <circle key={`p${p.i}`} cx={p.x} cy={p.y} r={4.5} fill="var(--color-series-1)" stroke="var(--color-card)" strokeWidth={2} />
            : <rect key={`t${p.i}`} x={p.x - 4.5} y={p.y - 4.5} width={9} height={9} rx={1.5} fill="var(--color-series-2)" stroke="var(--color-card)" strokeWidth={2} />))}
        </g>
        {active && (
          <g>
            {show === 'both' && members.map((i) => {
              const [x1, y1] = pos(i, 'photo')
              const [x2, y2] = pos(i, 'text')
              return <line key={`l${i}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--color-ink-3)" strokeWidth={1.5} />
            })}
            {members.map((i) => {
              const [px, py] = pos(i, 'photo')
              const [tx, ty] = pos(i, 'text')
              return (
                <g key={`m${i}`}>
                  {show !== 'texts' && <circle cx={px} cy={py} r={6.5} fill="var(--color-series-1)" stroke="var(--color-card)" strokeWidth={2} />}
                  {show !== 'photos' && <rect x={tx - 6.5} y={ty - 6.5} width={13} height={13} rx={2} fill="var(--color-series-2)" stroke="var(--color-card)" strokeWidth={2} />}
                </g>
              )
            })}
            {hover && (
              <circle cx={hover.x} cy={hover.y} r={10} fill="none" stroke="var(--color-ink)" strokeWidth={2} />
            )}
          </g>
        )}
      </svg>
      {hover && recipe && <PointTip recipe={recipe} kind={hover.kind} left={hover.x / W} top={hover.y / H} gap={14} />}
    </div>
  )
}

export function SpacePage() {
  const { t, name, lang } = useT()
  useTitle(t.nav.space)
  const [view, setView] = useState<'3d' | '2d'>('3d')
  const [model, setModel] = useState<'cnclip' | 'clip'>('cnclip')
  const [show, setShow] = useState<Show>('both')
  const [marked, setMarked] = useState<string | null>(null)
  const query = useQuery({ queryKey: ['space'], queryFn: api.space, staleTime: Infinity })
  const space = query.data

  const dishes = useMemo(() => {
    if (!space) return []
    const seen: Record<string, { id: string; zh: string; en: string }> = {}
    for (const r of space.recipes) seen[r.dish] ??= { id: r.dish, zh: r.zh, en: r.en }
    return Object.values(seen).sort((a, b) => name(a).localeCompare(name(b), lang === 'en' ? 'en' : 'zh-Hant'))
  }, [space, name, lang])

  const cosine = space?.models[model].cosine
  const markedDish = dishes.find((d) => d.id === marked)

  return (
    <div className="mx-auto max-w-6xl px-5 md:px-8">
      <h1 className="mt-6 text-[34px] font-extrabold leading-tight tracking-tight md:text-[44px]">{t.space.title}</h1>
      <Ornament className="mt-3" />
      <p className="mt-2.5 max-w-3xl text-[15px] leading-relaxed text-ink-2">{t.space.sub}</p>

      <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-semibold text-ink-2">{t.space.view}</span>
          <Segmented value={view} options={[['3d', '3D'], ['2d', '2D']]} onChange={setView} />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-semibold text-ink-2">{t.space.model}</span>
          <Segmented value={model} options={[['cnclip', t.model.cnclip], ['clip', t.model.clip]]} onChange={setModel} />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-semibold text-ink-2">{t.space.show}</span>
          <Segmented value={show} options={[['both', t.space.both], ['photos', t.space.photos], ['texts', t.space.texts]]} onChange={setShow} />
        </div>
        <label className="flex items-center gap-2">
          <span className="text-[13px] font-semibold text-ink-2">{t.space.pick}</span>
          <select
            value={marked ?? ''}
            onChange={(event) => setMarked(event.target.value || null)}
            className="h-9 rounded-full bg-fill px-3 text-[13px] font-semibold text-ink outline-none"
          >
            <option value="">{t.space.none}</option>
            {dishes.map((d) => <option key={d.id} value={d.id}>{name(d)}</option>)}
          </select>
        </label>
      </div>

      {query.isError && (
        <div className="mt-8 text-center">
          <p className="text-[17px] font-bold">{t.results.error((query.error as Error).message)}</p>
          <button type="button" onClick={() => void query.refetch()} className="mt-4 inline-flex h-11 items-center gap-2 rounded-full bg-ink px-5 font-semibold text-on-ink">
            <RotateCcw size={16} />
            {t.results.retry}
          </button>
        </div>
      )}
      {query.isPending && <div className="skeleton mt-5 aspect-[4/3] rounded-card md:aspect-[1000/620]" />}

      {space && cosine && (
        <>
          <section className="mt-5 rounded-card bg-card p-4 elev-card md:p-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <Legend solid={view === '3d'} />
              {markedDish && (
                <Link to={`/dish/${markedDish.id}`} className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink-2 hover:text-ink">
                  {t.space.open}: {name(markedDish)}
                  <ArrowRight size={14} />
                </Link>
              )}
            </div>
            {view === '3d'
              ? <Space3D space={space} model={model} show={show} marked={marked} />
              : <SpaceMap space={space} model={model} show={show} marked={marked} />}
            <p className="mt-3 text-[13px] text-ink-2">{view === '3d' ? t.space.hint3d : t.space.hint}</p>
          </section>

          <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_1.2fr]">
            <div>
              <p className="mb-2 text-[13px] font-semibold text-ink-2">{t.space.statNote} · {space.models[model].label}</p>
              <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1">
                <Stat label={t.space.statOwn} value={cosine.photo_own_text} />
                <Stat label={t.space.statOther} value={cosine.photo_other_text} />
                <Stat label={t.space.statPhoto} value={cosine.photo_photo} />
              </div>
            </div>
            <section className="rounded-card bg-card p-6 elev-card md:p-7">
              <h2 className="text-[19px] font-extrabold tracking-tight">{t.space.gapTitle}</h2>
              <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{t.space.gapBody(cosine.photo_own_text.toFixed(3), cosine.photo_photo.toFixed(3))}</p>
              <p className="mt-3 text-[15px] leading-relaxed text-ink-2">{t.space.clusterBody}</p>
            </section>
          </div>
        </>
      )}
    </div>
  )
}
