// The evaluation page: the numbers of explorer/eval_results.md (from /api/eval) as one bar chart per kind of
// query, with the site's own setting marked. One measure at a time; every number is also in each chart's table.
import { useQuery } from '@tanstack/react-query'
import { RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { api, type Evaluation, type Metrics } from '../api'
import { Ornament } from '../components/Ornament'
import { Segmented } from '../components/Segmented'
import { useT } from '../i18n'
import { cn } from '../lib/cn'
import { useTitle } from '../lib/title'

type Metric = keyof Metrics
type Row = { key: string; site?: boolean }
type SectionId = 'textZh' | 'textEn' | 'taste' | 'photo' | 'hybrid' | 'dish'

const METRICS: Metric[] = ['hit@1', 'p@5', 'mrr', 'ndcg@10']

// Which rows of eval_results.json each chart shows, in reading order; `site` is what the page itself does.
const SECTIONS: { id: SectionId; rows: Row[] }[] = [
  {
    id: 'textZh',
    rows: [
      { key: 'text/zh/bm25' },
      { key: 'text/zh/cnclip/text → recipe photos only' },
      { key: 'text/zh/cnclip/text → recipe texts only' },
      { key: 'text/zh/cnclip/text → photos + texts (50/50)' },
      { key: 'text/zh/clip/photos + texts + structured data (site)' },
      { key: 'text/zh/auto', site: true },
    ],
  },
  {
    id: 'textEn',
    rows: [
      { key: 'text/en/bm25' },
      { key: 'text/en/clip/text → recipe photos only' },
      { key: 'text/en/clip/text → recipe texts only' },
      { key: 'text/en/clip/text → photos + texts (50/50)' },
      { key: 'text/en/cnclip/photos + texts + structured data (site)' },
      { key: 'text/en/auto', site: true },
    ],
  },
  {
    // the taste and texture queries, with and without dataset/taste.json
    id: 'taste',
    rows: [
      { key: 'taste/without' },
      { key: 'taste/with', site: true },
    ],
  },
  {
    id: 'photo',
    rows: [
      { key: 'photo/cnclip/photo → recipe photos only' },
      { key: 'photo/cnclip/photo → recipe texts only' },
      { key: 'photo/clip/photo → photos + texts (80/20, site)' },
      { key: 'photo/cnclip/photo → photos + texts (80/20, site)', site: true },
    ],
  },
  {
    id: 'hybrid',
    rows: [
      { key: 'hybrid/text only' },
      { key: 'hybrid/photo only' },
      { key: 'hybrid/text + photo, 25% text' },
      { key: 'hybrid/text + photo, 50% text (site)', site: true },
      { key: 'hybrid/text + photo, 75% text' },
    ],
  },
  {
    // photo → dish name has one number per setting (top-1 accuracy), so the measure switch doesn't apply
    id: 'dish',
    rows: [
      { key: 'dish/cnclip#zero_shot' },
      { key: 'dish/cnclip#neighbours' },
      { key: 'dish/cnclip#score', site: true },
      { key: 'dish/clip#score' },
    ],
  },
]

function valueOf(data: Evaluation, key: string, metric: Metric): number | undefined {
  const [name, field] = key.split('#')
  const entry = data[name] as Record<string, number> | undefined
  return entry?.[field ?? metric]
}

const fmt = (x: number) => x.toFixed(3)

function BarChart({ id, rows, data, metric }: { id: SectionId; rows: Row[]; data: Evaluation; metric: Metric }) {
  const { t } = useT()
  const [hover, setHover] = useState<string | null>(null)
  const section = t.evaluation.sections[id]
  const accuracy = id === 'dish'
  const shown = rows.filter((row) => valueOf(data, row.key, metric) !== undefined)
  return (
    <section aria-labelledby={`eval-${id}`} className="rounded-card bg-card p-6 elev-card md:p-7">
      <h2 id={`eval-${id}`} className="text-[19px] font-extrabold tracking-tight">{section.title}</h2>
      <p className="mt-1 text-[13px] leading-relaxed text-ink-2">
        {section.sub} {accuracy ? `(${t.evaluation.accuracy})` : `(${t.evaluation.metrics[metric]})`}
      </p>
      <ul className="mt-5 space-y-1">
        {shown.map((row) => {
          const value = valueOf(data, row.key, metric)!
          const active = hover === row.key
          const [name, field] = row.key.split('#')
          const all = !field ? (data[name] as Metrics) : null
          return (
            <li
              key={row.key}
              tabIndex={0}
              onPointerEnter={() => setHover(row.key)}
              onPointerLeave={() => setHover(null)}
              onFocus={() => setHover(row.key)}
              onBlur={() => setHover(null)}
              aria-label={`${t.evaluation.rows[row.key]}: ${fmt(value)}`}
              className={cn('relative rounded-xl px-2 py-1.5 outline-none transition md:grid md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] md:items-center md:gap-4', active && 'bg-fill')}
            >
              <span className={cn('flex min-w-0 items-center gap-2 text-[13px] leading-snug', row.site ? 'font-bold text-ink' : 'text-ink-2')}>
                <span className="min-w-0">{t.evaluation.rows[row.key]}</span>
                {row.site && (
                  <span className="stamp shrink-0 text-[11px]">{t.evaluation.site}</span>
                )}
              </span>
              <span className="relative mt-1.5 mr-12 block h-4 md:mt-0">
                {/* the baseline */}
                <span className="absolute inset-y-[-3px] left-0 w-px bg-line" />
                <span
                  className="absolute inset-y-0 left-0 rounded-r-[4px] transition-[width] duration-500"
                  style={{ width: `${value * 100}%`, background: row.site ? 'var(--color-accent)' : 'var(--color-ink-3)', opacity: hover && !active ? 0.55 : 1 }}
                />
                <span
                  className="absolute top-1/2 -translate-y-1/2 pl-2 text-[13px] font-bold text-ink tabular"
                  style={{ left: `${value * 100}%` }}
                >
                  {fmt(value)}
                </span>
              </span>
              {active && all && (
                <span role="tooltip" className="pointer-events-none absolute right-2 top-full z-10 mt-1 rounded-xl bg-ink px-3 py-2 text-[12px] text-on-ink shadow-lg">
                  {METRICS.map((m) => (
                    <span key={m} className="flex justify-between gap-4">
                      <span className="font-bold tabular">{fmt(all[m])}</span>
                      <span className="opacity-75">{t.evaluation.metrics[m]}</span>
                    </span>
                  ))}
                </span>
              )}
            </li>
          )
        })}
      </ul>
      <details className="mt-4 text-[13px]">
        <summary className="cursor-pointer font-semibold text-ink-2 hover:text-ink">{t.evaluation.table}</summary>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left tabular">
            <thead className="text-ink-2">
              <tr>
                <th className="py-1.5 pr-3 font-semibold">{t.evaluation.setting}</th>
                {accuracy
                  ? <th className="py-1.5 pl-3 text-right font-semibold">{t.evaluation.accuracy}</th>
                  : METRICS.map((m) => <th key={m} className="py-1.5 pl-3 text-right font-semibold">{t.evaluation.metrics[m]}</th>)}
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => (
                <tr key={row.key} className={cn('border-t border-line', row.site && 'font-bold')}>
                  <td className="py-1.5 pr-3">{t.evaluation.rows[row.key]}</td>
                  {accuracy
                    ? <td className="py-1.5 pl-3 text-right">{fmt(valueOf(data, row.key, metric)!)}</td>
                    : METRICS.map((m) => <td key={m} className="py-1.5 pl-3 text-right">{fmt(valueOf(data, row.key, m)!)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  )
}

export function EvalPage() {
  const { t } = useT()
  useTitle(t.nav.eval)
  const [metric, setMetric] = useState<Metric>('ndcg@10')
  const query = useQuery({ queryKey: ['evaluation'], queryFn: api.evaluation, staleTime: Infinity })
  return (
    <div className="mx-auto max-w-6xl px-5 md:px-8">
      <h1 className="mt-6 text-[34px] font-extrabold leading-tight tracking-tight md:text-[44px]">{t.evaluation.title}</h1>
      <Ornament className="mt-3" />
      <p className="mt-2.5 max-w-3xl text-[15px] leading-relaxed text-ink-2">{t.evaluation.sub}</p>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <span className="text-[13px] font-semibold text-ink-2">{t.evaluation.metric}</span>
        <Segmented value={metric} options={METRICS.map((m) => [m, t.evaluation.metrics[m]])} onChange={setMetric} />
      </div>
      <p className="mt-2 text-[13px] text-ink-2">{t.evaluation.metricHelp[metric]}</p>

      {query.isError && (
        <div className="mt-8 text-center">
          <p className="text-[17px] font-bold">{t.results.error((query.error as Error).message)}</p>
          <button type="button" onClick={() => void query.refetch()} className="mt-4 inline-flex h-11 items-center gap-2 rounded-full bg-ink px-5 font-semibold text-on-ink">
            <RotateCcw size={16} />
            {t.results.retry}
          </button>
        </div>
      )}
      {query.isPending && <div className="skeleton mt-8 h-96 rounded-card" />}
      {query.data && (
        <div className="mt-6 grid gap-5 lg:grid-cols-2">
          {SECTIONS.map((section) => (
            <BarChart key={section.id} id={section.id} rows={section.rows} data={query.data} metric={metric} />
          ))}
        </div>
      )}
    </div>
  )
}
