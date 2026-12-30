// Logging a meal from a photo: the server first asks whether it is one of the site's dishes (engine.identify);
// when it is sure, that dish's serving as sold is offered, with the other guesses beside it. Otherwise, or when
// the person says it is none of them, Claude estimates the meal (explorer/estimate.py), and the numbers can be
// corrected before they are logged.
import { useMutation } from '@tanstack/react-query'
import { Camera, Plus, RotateCcw, Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useT } from '../i18n'
import { cn } from '../lib/cn'
import { meApi, useMeals, type Estimate, type EstimateResult, type MealGuess, type Totals } from '../lib/me'
import { toast } from '../lib/toast'
import { Photo } from './Photo'
import { Sheet } from './Sheet'

const field = 'h-10 w-full rounded-xl bg-canvas px-3 text-[14px] outline-none ring-1 ring-ink/30 focus:ring-2 focus:ring-ink tabular'
const primary = 'inline-flex h-11 items-center justify-center gap-2 rounded-full bg-ink px-5 text-[15px] font-semibold text-on-ink transition hover:opacity-90 disabled:opacity-40'

function Numbers({ values }: { values: Totals }) {
  const { t } = useT()
  return (
    <dl className="mt-3 grid grid-cols-4 gap-2 text-center">
      {(['kcal', 'protein', 'fat', 'carbs'] as const).map((key) => (
        <div key={key} className="rounded-xl py-2 ring-1 ring-ink/25">
          <dt className="text-[11px] text-ink-2">{key === 'kcal' ? 'kcal' : t.me.macros[key]}</dt>
          <dd className="font-display text-[17px] tabular">{Math.round(values[key] * 10) / 10}{key !== 'kcal' && <span className="font-sans text-[11px] text-ink-2"> g</span>}</dd>
        </div>
      ))}
    </dl>
  )
}

export function Portion({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const { t } = useT()
  const step = (by: number) => onChange(Math.min(5, Math.max(0.5, Math.round((value + by) * 2) / 2)))
  return (
    <div className="flex items-center gap-2">
      <span className="text-[13px] font-semibold text-ink-2">{t.me.portion}</span>
      <div className="flex items-center rounded-full ring-1 ring-ink/40">
        <button type="button" onClick={() => step(-0.5)} aria-label="−" className="grid size-9 place-items-center rounded-full text-[18px] hover:bg-fill">−</button>
        <span className="min-w-[4.5em] text-center text-[14px] font-semibold tabular">{t.me.portions(value)}</span>
        <button type="button" onClick={() => step(0.5)} aria-label="+" className="grid size-9 place-items-center rounded-full text-[18px] hover:bg-fill">+</button>
      </div>
    </div>
  )
}

function Guesses({ guesses, chosen, onPick }: { guesses: MealGuess[]; chosen?: string; onPick: (g: MealGuess) => void }) {
  const { t, name } = useT()
  return (
    <ul className="mt-2 grid grid-cols-3 gap-2">
      {guesses.map((g) => (
        <li key={g.dish}>
          <button
            type="button"
            onClick={() => onPick(g)}
            aria-pressed={chosen === g.dish}
            className={cn('block w-full rounded-2xl p-1.5 text-left transition', chosen === g.dish ? 'seal' : 'ring-1 ring-ink/25 hover:bg-fill')}
          >
            <span className="framed block aspect-[4/3] overflow-hidden rounded-xl bg-fill"><Photo src={g.photo} sizes="120px" /></span>
            <span className="mt-1.5 block truncate px-0.5 text-[13px] font-bold">{name(g)}</span>
            <span className="block px-0.5 text-[11px] text-ink-2 tabular">{t.estimate.sure(t.pct(g.score))}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

/** Claude's estimate, with its numbers open to correction. */
function ClaudeEstimate({ estimate, day, onDone }: { estimate: Estimate; day: string; onDone: () => void }) {
  const { t, lang } = useT()
  const { add } = useMeals()
  const [values, setValues] = useState<Totals>({ kcal: estimate.kcal, protein: estimate.protein, fat: estimate.fat, carbs: estimate.carbs })
  const [title, setTitle] = useState(lang === 'en' ? estimate.name_en : estimate.name_zh)
  const [portion, setPortion] = useState(1)
  if (!estimate.is_food) return <p className="mt-4 rounded-xl bg-accent-soft px-3.5 py-3 text-[14px] text-accent-ink">{t.estimate.notFood}</p>
  return (
    <div className="mt-4">
      <p className="flex items-center gap-2 text-[13px] font-semibold text-ink-2">
        <Sparkles size={15} className="text-accent" />
        {t.estimate.claude}
        <span className="stamp text-[11px]">{t.estimate.confidence[estimate.confidence]}</span>
      </p>
      <input value={title} onChange={(e) => setTitle(e.target.value)} aria-label={t.me.name} className="mt-2 w-full border-b border-dashed border-ink/40 bg-transparent pb-1 font-display text-[24px] outline-none focus:border-ink" />
      {estimate.items.length > 0 && (
        <p className="mt-2 text-[13px] text-ink-2">
          {t.estimate.items}{lang === 'en' ? ': ' : '：'}{estimate.items.map((item) => `${lang === 'en' ? item.name_en : item.name_zh} ${Math.round(item.grams)} g`).join(lang === 'en' ? ', ' : '、')}
        </p>
      )}
      <div className="mt-3 grid grid-cols-4 gap-2">
        {(['kcal', 'protein', 'fat', 'carbs'] as const).map((key) => (
          <label key={key} className="block text-center text-[11px] text-ink-2">
            {key === 'kcal' ? 'kcal' : `${t.me.macros[key]} g`}
            <input type="number" min={0} step="any" value={values[key]} onChange={(e) => setValues((v) => ({ ...v, [key]: Number(e.target.value) }))} className={cn(field, 'mt-1 text-center')} />
          </label>
        ))}
      </div>
      <p className="mt-2 text-[12px] leading-relaxed text-ink-3">{lang === 'en' ? estimate.note_en : estimate.note_zh} {t.estimate.estimateNote} {t.estimate.edit}</p>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <Portion value={portion} onChange={setPortion} />
        <button
          type="button"
          disabled={add.isPending || !title.trim()}
          onClick={() => add.mutate({ day, source: 'claude', portion, name_zh: lang === 'en' ? estimate.name_zh : title, name_en: lang === 'en' ? title : estimate.name_en, ...values }, { onSuccess: onDone })}
          className={primary}
        >
          <Plus size={17} />
          {t.me.log}
        </button>
      </div>
    </div>
  )
}

export function MealPhoto({ day, onClose }: { day: string; onClose: () => void }) {
  const { t, name } = useT()
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [chosen, setChosen] = useState<MealGuess | null>(null)
  const [portion, setPortion] = useState(1)
  const { add } = useMeals()
  const ask = useMutation({
    mutationFn: ({ photo, claude }: { photo: File; claude: boolean }) => meApi.estimate(photo, claude),
    onSuccess: (result: EstimateResult) => setChosen(result.match),
  })

  useEffect(() => {
    input.current?.click()
  }, [])
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview)
  }, [preview])

  const pick = (next: File | undefined) => {
    if (!next) return
    setFile(next)
    setPreview(URL.createObjectURL(next))
    setChosen(null)
    setPortion(1)
    ask.mutate({ photo: next, claude: false })
  }
  const result = ask.data
  const logDish = () => {
    if (!chosen) return
    add.mutate({ day, dish: chosen.dish, portion, source: 'photo' }, {
      onSuccess: (r) => {
        if (r.new_stamp) toast(t.me.stamped(name(chosen)), name(chosen))
        onClose()
      },
    })
  }

  return (
    <Sheet title={t.estimate.title} onClose={onClose} closeLabel={t.estimate.close}>
      <input ref={input} type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
      {!file && (
        <button type="button" onClick={() => input.current?.click()} className="hatch flex w-full flex-col items-center gap-2 rounded-card py-12 text-[15px] font-semibold ring-1 ring-ink/40">
          <Camera size={28} />
          {t.estimate.title}
        </button>
      )}
      {preview && (
        <div className="flex items-start gap-4">
          <img src={preview} alt="" className="size-24 shrink-0 rounded-tile object-cover ring-1 ring-ink/40" />
          <div className="min-w-0 flex-1 pt-1">
            {ask.isPending && <p className="text-[14px] text-ink-2" role="status">{ask.variables?.claude ? t.estimate.asking : t.estimate.reading}</p>}
            {result?.match && chosen && (
              <>
                <p className="text-[13px] font-semibold text-ink-2">{t.estimate.site}</p>
                <p className="mt-1 font-display text-[24px] leading-tight">{name(chosen)}</p>
              </>
            )}
            <button type="button" onClick={() => input.current?.click()} className="mt-2 inline-flex items-center gap-1 text-[13px] font-semibold text-ink-2 hover:text-ink">
              <RotateCcw size={13} />
              {t.estimate.again}
            </button>
          </div>
        </div>
      )}

      {result && !ask.isPending && (
        <>
          {chosen && (
            <div className="mt-4">
              <Numbers values={{ kcal: chosen.serving.kcal * portion, protein: chosen.serving.protein * portion, fat: chosen.serving.fat * portion, carbs: chosen.serving.carbs * portion }} />
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <Portion value={portion} onChange={setPortion} />
                <button type="button" disabled={add.isPending} onClick={logDish} className={primary}><Plus size={17} />{t.me.log}</button>
              </div>
            </div>
          )}
          {result.kind === 'claude' && result.estimate && !chosen && <ClaudeEstimate estimate={result.estimate} day={day} onDone={onClose} />}
          {result.kind === 'error' && result.error && (
            <p role="alert" className="mt-4 rounded-xl bg-accent-soft px-3.5 py-3 text-[14px] text-accent-ink">{t.estimate.errors[result.error] ?? t.estimate.errors.failed}</p>
          )}
          {result.guesses.length > 0 && (
            <div className="mt-6 border-t border-line pt-4">
              <p className="text-[13px] font-semibold text-ink-2">{t.estimate.others}</p>
              <Guesses guesses={result.guesses} chosen={chosen?.dish} onPick={(g) => { setChosen(g); setPortion(1) }} />
            </div>
          )}
          {result.kind !== 'claude' && file && (
            <div className="mt-4">
              <button
                type="button"
                onClick={() => { setChosen(null); ask.mutate({ photo: file, claude: true }) }}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full text-[14px] font-semibold ring-1 ring-ink/45 transition hover:bg-fill"
              >
                <Sparkles size={16} className="text-accent" />
                {t.estimate.notThese}
              </button>
              <p className="mt-1.5 text-center text-[12px] text-ink-3">{t.estimate.claudeNote}</p>
            </div>
          )}
        </>
      )}
    </Sheet>
  )
}
