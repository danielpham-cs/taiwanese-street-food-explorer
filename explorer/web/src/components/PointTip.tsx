import { photoAt, type Space } from '../api'
import { useT } from '../i18n'

/** The card beside a pointed-at point of the embedding map, flat or 3-D: the recipe's photo, its dish and its title.
 *  left and top place it, as shares of the map's width and height; it opens away from the nearer edges. */
export function PointTip({ recipe, kind, left, top, gap }: {
  recipe: Space['recipes'][number]
  kind: 'photo' | 'text'
  left: number
  top: number
  gap: number
}) {
  const { t, name } = useT()
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-10 flex w-56 gap-3 rounded-2xl bg-card p-2.5 elev-lift"
      style={{
        left: `${left * 100}%`, top: `${top * 100}%`,
        transform: `translate(${left > 0.6 ? `calc(-100% - ${gap}px)` : `${gap}px`}, ${top > 0.6 ? `calc(-100% - ${gap}px)` : `${gap}px`})`,
      }}
    >
      <img src={photoAt(`/photos/${recipe.id}.jpg`, 160)} alt="" className="size-14 shrink-0 rounded-xl object-cover" />
      <div className="min-w-0">
        <p className="truncate text-[15px] font-bold text-ink">{name(recipe)}</p>
        <p className="truncate text-[12px] text-ink-2">{kind === 'photo' ? t.space.tooltipPhoto : t.space.tooltipText} · {recipe.title}</p>
      </div>
    </div>
  )
}
