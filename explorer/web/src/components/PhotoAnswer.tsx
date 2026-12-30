import { ArrowRight, TriangleAlert } from 'lucide-react'
import { Link } from 'react-router'
import type { Guess, SearchResponse } from '../api'
import { useT } from '../i18n'

/** "What is this photo?": the most likely dish, how sure, and the runners-up. When the photo doesn't look like
 *  food at all (zero-shot, see FOOD_PROMPTS in engine.py), a warning takes the guess's place: CLIP always has a
 *  closest dish, and naming one for a photo of a car would only mislead. */
export function PhotoAnswer({ guesses, photo, food }: { guesses: Guess[]; photo?: string; food?: SearchResponse['food'] }) {
  const { t, name, other } = useT()
  const [top, ...rest] = guesses
  if (food && !food.looks_like_food) {
    return (
      <div role="status" className="rise flex items-center gap-4 rounded-card bg-accent-soft p-3 pr-4 md:gap-6 md:p-4 md:pr-6">
        {photo && <img src={photo} alt="" className="size-24 shrink-0 rounded-tile object-cover md:size-32" />}
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-[18px] font-bold text-ink md:text-[20px]">
            <TriangleAlert size={20} className="shrink-0 text-accent-ink" />
            {t.photo.notFoodTitle}
          </p>
          <p className="mt-1 text-[14px] leading-relaxed text-ink-2">{t.photo.notFoodBody(t.pct(food.score))}</p>
        </div>
      </div>
    )
  }
  if (!top) return null
  return (
    <section
      className="rise flex items-center gap-4 rounded-card bg-card p-3 pr-4 elev-card md:gap-6 md:p-4 md:pr-6"
    >
      {photo && (
        <span className="framed size-24 shrink-0 overflow-hidden rounded-tile md:size-32">
          <img src={photo} alt="" className="size-full object-cover" />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p><span className="stamp text-[13px]">{t.photo.looksLike}</span></p>
        <h2 className="mt-2 truncate text-[26px] font-extrabold leading-tight tracking-tight md:text-[34px]">{name(top)}</h2>
        <p className="truncate text-[14px] text-ink-2">{other(top)}</p>
        <div className="mt-3 flex items-center gap-2.5">
          <span className="text-[12px] font-semibold text-ink-2">{t.photo.confidence}</span>
          <span
            className="h-1.5 w-28 overflow-hidden rounded-full bg-fill md:w-40"
            role="meter"
            aria-valuenow={Math.round(top.score * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={t.photo.confidence}
          >
            <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.round(top.score * 100)}%` }} />
          </span>
          <span className="text-[13px] font-bold tabular">{t.pct(top.score)}</span>
        </div>
        {rest.length > 0 && (
          <p className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[13px] text-ink-2">
            {t.photo.couldBe}
            {rest.map((g) => (
              <Link key={g.dish} to={`/dish/${g.dish}`} className="rounded-full bg-fill px-2.5 py-1 font-semibold text-ink transition hover:bg-fill-2">
                {name(g)} <span className="font-medium text-ink-3 tabular">{t.pct(g.score)}</span>
              </Link>
            ))}
          </p>
        )}
      </div>
      <Link
        to={`/dish/${top.dish}`}
        className="hidden h-12 shrink-0 items-center gap-2 rounded-full bg-ink px-6 font-semibold text-on-ink transition hover:opacity-90 sm:inline-flex"
      >
        {t.photo.seeRecipes}
        <ArrowRight size={17} />
      </Link>
    </section>
  )
}
