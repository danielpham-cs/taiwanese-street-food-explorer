import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { RotateCcw, SearchX } from 'lucide-react'
import { useMemo } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { api } from '../api'
import { DishAnswer } from '../components/DishAnswer'
import { FilterBar } from '../components/FilterBar'
import { PhotoAnswer } from '../components/PhotoAnswer'
import { usePhotoSearch } from '../components/PhotoSearch'
import { ResultCard, ResultSkeleton } from '../components/ResultCard'
import { SearchBar } from '../components/SearchBar'
import { Segmented } from '../components/Segmented'
import { useT } from '../i18n'
import { cn } from '../lib/cn'
import { dishAnswer } from '../lib/dish-answer'
import { fromParams, hasQuery, searchHref, toParams, type SearchState } from '../lib/search-state'
import { useTitle } from '../lib/title'
import { getUpload } from '../lib/uploads'

export function SearchPage() {
  const words = useT()
  const { t, name } = words
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { search: searchPhoto } = usePhotoSearch()

  const state = useMemo(() => fromParams(params), [params])
  const upload = getUpload(state.upload)
  const uploadLost = Boolean(state.upload && !upload)
  const effective: SearchState = uploadLost ? { ...state, upload: undefined } : state
  const key = toParams(effective).toString()
  useTitle(state.q || t.results.forPhoto)

  const results = useQuery({
    queryKey: ['search', key],
    queryFn: async () => {
      const started = performance.now()
      const data = await api.search(effective)
      return { ...data, q: effective.q, seconds: (performance.now() - started) / 1000 }
    },
    enabled: hasQuery(effective),
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
  })
  const status = useQuery({
    queryKey: ['status'],
    queryFn: api.status,
    refetchInterval: (query) => (query.state.data && Object.values(query.state.data.models).every(Boolean) ? false : 1500),
  })
  const meta = useQuery({ queryKey: ['meta'], queryFn: api.meta, staleTime: Infinity })

  const go = (next: SearchState) => navigate(`/search?${toParams(next)}`)
  const photoUrl = upload?.url ?? (state.like ? `/photos/${state.like}.jpg` : undefined)
  const data = results.data
  const warming = results.isFetching && status.data && !Object.values(status.data.models).every(Boolean)
  const stale = results.isPlaceholderData
  // a text search clearly about one dish gets that dish in short above the results
  const answer = data?.mode === 'text' && meta.data ? dishAnswer(data.q, data.results, meta.data.dishes) : null

  if (!hasQuery(effective)) {
    return (
      <div className="mx-auto max-w-3xl px-5 pt-10 text-center md:pt-16">
        <SearchBar query="" autoFocus onSearch={(q) => go({ ...state, q })} onPhoto={(file) => void searchPhoto(file)} />
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {t.suggestions.map(([label, q]) => (
            <Link key={label} to={searchHref({ q })} className="rounded-full bg-card px-4 py-2 text-[14px] font-medium text-ink-2 elev-card hover:text-ink">
              {label}
            </Link>
          ))}
        </div>
      </div>
    )
  }

  // Without conditions every dish "matches", so the count only means something once something is filtered.
  const conditions = Object.keys(state.filters).length > 0
    || (data?.parsed?.chips ?? []).some((chip) => chip.kind === 'filter' && !state.off.includes(chip.key))
  const heading = !data
    ? ' '
    : conditions
      ? state.all ? t.results.matchRecipes(data.total_matches) : t.results.matchDishes(data.total_dishes)
      : state.all ? t.results.bestRecipes : t.results.best
  const seconds = data ? data.seconds.toFixed(2) : ''
  const summary = warming
    ? t.results.loadingModels
    : data
      ? conditions ? t.results.filtered(data.total_matches, seconds) : t.results.ranked(seconds)
      : ''

  return (
    <div className="mx-auto max-w-6xl px-5 md:px-8">
      <div className="sticky top-16 z-30 -mx-5 bg-canvas/85 px-5 pb-3 pt-2 backdrop-blur-xl md:top-[72px] md:-mx-8 md:px-8">
        <SearchBar
          size="compact"
          query={state.q}
          photo={photoUrl}
          onSearch={(q) => go({ ...state, q, off: [] })}
          onPhoto={(file) => void searchPhoto(file)}
          onClearPhoto={() => go({ ...state, upload: undefined, like: undefined, others: undefined })}
        />
      </div>

      <div className="mt-1">
        <FilterBar state={state} chips={data?.parsed?.chips ?? []} onChange={go} />
      </div>

      {uploadLost && (
        <p className="mt-4 rounded-2xl bg-accent-soft px-4 py-3 text-[14px] text-accent-ink">{t.results.uploadLost}</p>
      )}

      {data && (['photo', 'text'] as const).map((kind) => {
        const found = data.off_topic?.[kind]
        return found && (
          <div key={kind} role="status" className="mt-4 rounded-2xl bg-accent-soft px-4 py-3 text-[14px] text-accent-ink">
            <p className="font-semibold">{t.results.offTopic(kind, name(found.looks_like))}</p>
            <p className="mt-0.5">{t.results.offTopicNote}</p>
          </div>
        )
      })}

      {data?.dish_guess && !state.others && !data.off_topic?.photo && (
        <div className="mt-5">
          <PhotoAnswer guesses={data.dish_guess} photo={photoUrl} food={data.food} />
        </div>
      )}

      {answer && (
        <div className={cn('mt-5 transition-opacity', stale && 'opacity-50')}>
          <DishAnswer key={answer.dish.id} answer={answer} />
        </div>
      )}

      <div className="mt-8 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          {data?.query_photo && state.like && (
            <p className="mb-1 truncate text-[13px] font-semibold text-ink-2">
              {t.photo.similarTo}
              <span className="text-ink">{name({ zh: data.query_photo.dish_zh, en: data.query_photo.dish_en })}</span>
              {state.others ? ` · ${t.photo.otherDishes}` : ''}
            </p>
          )}
          <h1 className="text-[24px] font-extrabold leading-tight tracking-tight md:text-[28px]">{heading}</h1>
          <p className={cn('mt-1 min-h-[1.25rem] text-[13px] text-ink-2', warming && 'text-accent-ink')}>{summary}</p>
          {data && !warming && (
            <p className="text-[12px] text-ink-3">
              {[data.models_used.text && t.model.usedText(data.models_used.text), data.models_used.photo && t.model.usedPhoto(data.models_used.photo)]
                .filter(Boolean).join(' · ')}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label={t.model.label} className="flex items-center gap-2">
            <span className="text-[13px] font-semibold text-ink-2">{t.model.label}</span>
            <Segmented
              value={state.model ?? 'auto'}
              options={[['auto', t.model.auto], ['cnclip', t.model.cnclip], ['clip', t.model.clip]]}
              onChange={(value) => go({ ...state, model: value === 'auto' ? undefined : value })}
            />
          </div>
          <Segmented
            value={state.all ? 'all' : 'dish'}
            options={[['dish', t.results.byDish], ['all', t.results.allRecipes]]}
            onChange={(value) => go({ ...state, all: value === 'all' || undefined })}
          />
        </div>
      </div>

      {results.isError && !data && (
        <div className="mt-8 flex flex-col items-center rounded-card bg-card px-6 py-12 text-center elev-card">
          <p className="text-[17px] font-bold">{t.results.error((results.error as Error).message)}</p>
          <button
            type="button"
            onClick={() => void results.refetch()}
            className="mt-5 inline-flex h-11 items-center gap-2 rounded-full bg-ink px-5 font-semibold text-on-ink"
          >
            <RotateCcw size={16} />
            {t.results.retry}
          </button>
        </div>
      )}

      {data && data.results.length === 0 && !results.isFetching && (
        <div className="mt-8 flex flex-col items-center rounded-card bg-card px-6 py-14 text-center elev-card">
          <span className="grid size-14 place-items-center rounded-full bg-fill text-ink-2">
            <SearchX size={26} />
          </span>
          <p className="mt-4 text-[20px] font-extrabold tracking-tight">{t.results.emptyTitle}</p>
          <p className="mt-2 text-[14px] text-ink-2">
            {Object.keys(state.filters).length || data.parsed?.chips.length ? t.results.emptyWithFilters : t.results.emptyNoFilters}
          </p>
        </div>
      )}

      <div className={cn('mt-5 grid grid-cols-1 gap-3 transition-opacity sm:grid-cols-2 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4', stale && 'opacity-50')}>
        {results.isPending
          ? Array.from({ length: 8 }, (_, i) => <ResultSkeleton key={i} />)
          : data?.results.map((result, i) => (
              <ResultCard key={`${result.id}-${state.all ? 'r' : 'd'}`} result={result} grouped={!state.all} index={i} />
            ))}
      </div>

      <datalist id="ingredient-names">
        {meta.data?.ingredients.map((item) => <option key={item.zh} value={name(item)} />)}
      </datalist>
    </div>
  )
}
