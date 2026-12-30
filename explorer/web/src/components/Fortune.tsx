// 抽籤: 今晚吃什麼, asked of a tube of fortune sticks as at a temple. Shake it, a stick comes out, and its slip
// gives a verse and tonight's dish: one of the site's dishes at random, with the verse picked at random too.
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { api, type DishCard } from '../api'
import { useT } from '../i18n'
import { cn } from '../lib/cn'
import { FortuneStick, FortuneTube } from './art'
import { Photo } from './Photo'
import { Sheet } from './Sheet'

type Draw = { n: number; dish: DishCard; verse: number }
const SHAKE_MS = 1300

export function Fortune({ onClose }: { onClose: () => void }) {
  const { t, name, other, lang } = useT()
  const meta = useQuery({ queryKey: ['meta'], queryFn: api.meta, staleTime: Infinity })
  const [shaking, setShaking] = useState(false)
  const [draw, setDraw] = useState<Draw | null>(null)
  const dishes = meta.data?.dishes ?? []

  const shake = () => {
    if (!dishes.length || shaking) return
    setDraw(null)
    setShaking(true)
    const i = Math.floor(Math.random() * dishes.length)
    const verse = Math.floor(Math.random() * t.fortune.verses.length)
    setTimeout(() => {
      setShaking(false)
      setDraw({ n: i + 1, dish: dishes[i], verse })
    }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : SHAKE_MS)
  }
  const verse = draw ? t.fortune.verses[draw.verse] : null

  return (
    <Sheet title={t.fortune.title} onClose={onClose} closeLabel={t.fortune.close}>
      {!draw && (
        <div className="flex flex-col items-center pb-2 pt-2 text-center">
          <p className="text-[14px] text-ink-2">{t.fortune.sub}</p>
          <button type="button" onClick={shake} disabled={!dishes.length} aria-label={t.fortune.shake} className="mt-4 rounded-card outline-offset-4">
            <FortuneTube className={cn('w-[150px]', shaking && 'shake')} />
          </button>
          <button type="button" onClick={shake} disabled={!dishes.length || shaking} className="mt-5 inline-flex h-12 items-center rounded-full bg-accent px-7 text-[16px] font-semibold text-white transition hover:brightness-95 disabled:opacity-60" aria-live="polite">
            {shaking ? t.fortune.shaking : t.fortune.shake}
          </button>
        </div>
      )}
      {draw && verse && (
        <div className="rise">
          <div className="flex gap-4">
            <FortuneStick n={t.fortune.number(draw.n)} className="stick-out h-[180px] w-[34px] shrink-0" />
            <div className="min-w-0 bg-card flex-1 rounded-tile p-4 ring-1 ring-ink/45">
              <div className="flex items-center justify-between gap-2">
                <p className="font-display text-[18px]">{t.fortune.number(draw.n)}</p>
                <span className="stamp text-[14px]">{verse.level}</span>
              </div>
              <div className="rule-dots mt-2" />
              {lang === 'en' ? (
                <div className="mt-3 space-y-0.5 font-display text-[15px] italic leading-snug">{verse.lines.map((l) => <p key={l}>{l}</p>)}</div>
              ) : (
                <div className="mt-3 flex justify-center">
                  <div className="h-[158px] font-display text-[19px] leading-none" style={{ writingMode: 'vertical-rl' }}>
                    {verse.lines.map((l) => <p key={l} className="ml-3 tracking-[0.18em] last:ml-0">{l}</p>)}
                  </div>
                </div>
              )}
              <p className="mt-3 text-[13px] leading-relaxed"><span className="font-bold text-accent-ink">{t.fortune.meaning}{lang === 'en' ? ': ' : '：'}</span>{verse.meaning}</p>
            </div>
          </div>
          <Link to={`/dish/${draw.dish.id}`} onClick={onClose} className="group mt-4 flex items-center gap-4 rounded-card bg-canvas p-2 pr-4 ring-1 ring-ink/45 transition hover:bg-fill">
            <span className="framed block size-20 shrink-0 overflow-hidden rounded-tile bg-fill"><Photo src={draw.dish.photo} sizes="96px" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[12px] font-semibold text-ink-2">{t.fortune.eat}</span>
              <span className="block truncate font-display text-[24px] leading-tight">{name(draw.dish)}</span>
              <span className="block truncate text-[13px] text-ink-2">{other(draw.dish)} · {draw.dish.sold?.kcal ?? draw.dish.kcal} kcal</span>
            </span>
            <ArrowRight size={18} className="shrink-0 transition group-hover:translate-x-0.5" />
          </Link>
          <div className="mt-4 flex gap-2">
            <button type="button" onClick={shake} className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full text-[14px] font-semibold ring-1 ring-ink/45 transition hover:bg-fill">
              <RotateCcw size={15} />
              {t.fortune.again}
            </button>
            <Link to={`/dish/${draw.dish.id}`} onClick={onClose} className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-ink text-[14px] font-semibold text-on-ink transition hover:opacity-90">
              {t.fortune.go}
              <ArrowRight size={15} />
            </Link>
          </div>
        </div>
      )}
    </Sheet>
  )
}
