// The dish page: photos and recipes to choose from, then ingredients for any number of servings, the method,
// nutrition, and other dishes that look alike. /dish/:id?r=<recipe>
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ArrowLeft, ArrowUpRight, ChefHat, Leaf, RotateCcw, ScanSearch, Timer } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { api, type Card, type Dish, type Recipe } from '../api'
import { Ingredients } from '../components/Ingredients'
import { NutritionCard } from '../components/NutritionCard'
import { CookMode, useCook } from '../components/CookMode'
import { DishActions } from '../components/DishActions'
import { DishMap } from '../components/DishMap'
import { Photo } from '../components/Photo'
import { TasteTags } from '../components/TasteTags'
import { useT } from '../i18n'
import { tidy } from '../lib/amount'
import { cn } from '../lib/cn'
import { searchHref } from '../lib/search-state'
import { useTimers } from '../lib/timers'
import { useTitle } from '../lib/title'

function Fact({ label, value, sub, href }: { label: string; value: ReactNode; sub?: string; href?: string }) {
  const body = (
    <>
      <span className="block text-[13px] text-ink-2">{label}</span>
      <span className="mt-1 block text-[22px] font-extrabold leading-tight tracking-tight tabular md:text-[24px]">{value}</span>
      {sub && <span className="mt-1 block text-[12px] leading-snug text-ink-2">{sub}</span>}
    </>
  )
  const box = 'block min-w-0 flex-1 px-4 first:pl-0 last:pr-0 md:px-5'
  return href ? <a href={href} className={box}>{body}</a> : <div className={box}>{body}</div>
}

function RecipePicker({ dish, chosen }: { dish: Dish; chosen: Card }) {
  const { t } = useT()
  const many = dish.recipe_list.length > 1
  return (
    <div>
      <p className="text-[14px] font-semibold text-ink-2">{many ? t.dish.pick(dish.recipe_list.length) : t.dish.only}</p>
      {many && (
        <div className="no-scrollbar -mx-5 mt-2.5 flex gap-2 overflow-x-auto px-5 py-1 md:mx-0 md:grid md:grid-cols-6 md:overflow-visible md:px-0 lg:grid-cols-4">
          {dish.recipe_list.map((recipe) => {
            const on = recipe.id === chosen.id
            return (
              <Link
                key={recipe.id}
                to={`/dish/${dish.id}?r=${recipe.id}`}
                replace
                preventScrollReset
                aria-current={on ? 'true' : undefined}
                className={cn('w-[104px] shrink-0 rounded-[18px] p-1 transition md:w-auto', on ? 'bg-card outline-2 outline-ink' : 'hover:bg-card')}
              >
                <span className="block aspect-[4/3] overflow-hidden rounded-[14px] bg-fill">
                  <Photo src={recipe.photo} sizes="120px" />
                </span>
                <span className={cn('block truncate px-1.5 pt-1.5 text-[12px]', on ? 'font-bold' : 'font-medium')} title={recipe.title}>
                  {recipe.title}
                </span>
                <span className="block truncate px-1.5 pb-1 text-[12px] text-ink-2 tabular">{t.results.minutes(recipe.minutes)}</span>
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}

function Method({ recipe, onCook }: { recipe: Recipe; onCook: (step: number) => void }) {
  const { t } = useT()
  // timers keep going after cook mode is closed: say so here, and take the cook back to the step they're on
  const running = useTimers().filter((timer) => timer.recipe === recipe.id)
  return (
    <section aria-labelledby="steps-title" className="rounded-card bg-card p-6 elev-card md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="steps-title" className="text-[22px] font-extrabold tracking-tight">{t.dish.steps}</h2>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {running.length > 0 && (
            <button
              type="button"
              onClick={() => onCook(running[running.length - 1].step)}
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-accent-soft px-4 text-[14px] font-semibold text-accent-ink transition hover:brightness-95"
            >
              <Timer size={16} />
              {t.cook.running(running.length)}
            </button>
          )}
          <button
            type="button"
            onClick={() => onCook(0)}
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-ink px-4 text-[14px] font-semibold text-on-ink transition active:scale-[0.98]"
          >
            <ChefHat size={16} />
            {running.length > 0 ? t.cook.back : t.cook.start}
          </button>
        </div>
      </div>
      {t.dish.stepsNote && <p className="mt-1.5 text-[14px] text-ink-2">{t.dish.stepsNote}</p>}
      <ol className="mt-6 space-y-6" lang="zh-Hant">
        {recipe.steps.map((step, i) => (
          <li key={i} className="flex gap-4 md:gap-5">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-ink text-[16px] font-extrabold text-on-ink tabular">{i + 1}</span>
            <span className="max-w-[40em] pt-1 text-[17px] leading-[1.75]">{tidy(step)}</span>
          </li>
        ))}
      </ol>
      <a
        href={recipe.url}
        target="_blank"
        rel="noreferrer"
        className="mt-7 inline-flex items-center gap-1 text-[14px] font-semibold text-ink-2 underline-offset-4 hover:text-ink hover:underline"
      >
        {t.dish.sourceLink}
        <ArrowUpRight size={15} />
      </a>
    </section>
  )
}

function LooksAlike({ recipe }: { recipe: Recipe }) {
  const { t, lang } = useT()
  return (
    <section className="mt-14 print:hidden md:mt-20">
      <div className="mb-5 flex items-end justify-between gap-4">
        <div>
          <h2 className="text-[24px] font-extrabold leading-tight tracking-tight md:text-[28px]">{t.dish.similar}</h2>
          <p className="mt-1 text-[14px] text-ink-2">{t.dish.similarSub}</p>
        </div>
        <Link
          to={searchHref({ like: recipe.id, others: true })}
          aria-label={t.dish.searchLike}
          className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-card px-3.5 text-[14px] font-semibold elev-card transition hover:elev-lift sm:px-5"
        >
          <ScanSearch size={17} />
          <span className="hidden sm:inline">{t.dish.searchLike}</span>
        </Link>
      </div>
      <div className="no-scrollbar -mx-5 flex snap-x scroll-px-5 gap-3 overflow-x-auto px-5 pb-4 md:mx-0 md:grid md:grid-cols-4 md:gap-5 md:overflow-visible md:px-0">
        {recipe.similar.map((other) => (
          <Link key={other.id} to={`/dish/${other.dish}?r=${other.id}`} className="group w-[44vw] max-w-[200px] shrink-0 snap-start md:w-auto md:max-w-none">
            <span className="block aspect-square overflow-hidden rounded-tile bg-fill md:aspect-[4/3]">
              <Photo src={other.photo} alt="" sizes="(min-width: 768px) 280px, 44vw" className="transition-transform duration-700 group-hover:scale-[1.04]" />
            </span>
            <span className="mt-2.5 block truncate text-[16px] font-bold">{lang === 'en' ? other.dish_en : other.dish_zh}</span>
            <span className="block truncate text-[13px] text-ink-2 tabular">
              {t.results.kcal(other.serving.kcal)}
            </span>
          </Link>
        ))}
      </div>
    </section>
  )
}

function Skeleton() {
  return (
    <div className="mt-4 grid gap-6 lg:grid-cols-[1.1fr_1fr] lg:gap-10">
      <div className="skeleton aspect-[4/3] rounded-card" />
      <div className="space-y-4 pt-4">
        <div className="skeleton h-14 w-2/3 rounded-2xl" />
        <div className="skeleton h-5 w-1/3 rounded-full" />
        <div className="skeleton h-20 w-full rounded-2xl" />
      </div>
    </div>
  )
}

export function DishPage() {
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const location = useLocation()
  const { t, name, other } = useT()
  const dish = useQuery({ queryKey: ['dish', id], queryFn: () => api.dish(id), staleTime: Infinity })
  const data = dish.data
  const chosen = data?.recipe_list.find((r) => r.id === params.get('r')) ?? data?.recipe_list.find((r) => r.id === data.recipe)
  const detail = useQuery({
    queryKey: ['recipe', chosen?.id],
    queryFn: () => api.recipe(chosen!.id),
    enabled: Boolean(chosen),
    staleTime: Infinity,
    placeholderData: keepPreviousData,
  })
  useTitle(data ? name(data) : undefined)
  // the previous recipe stays up while the next one of the same dish loads, but never another dish's
  const recipe = detail.data?.dish === id ? detail.data : undefined
  const failed = dish.error ?? detail.error
  const cook = useCook(recipe?.steps.length ?? 0)

  return (
    <div className="mx-auto max-w-6xl px-5 md:px-8">
      <button
        type="button"
        onClick={() => (location.key !== 'default' ? navigate(-1) : navigate('/'))}
        className="-ml-2 mt-2 inline-flex h-10 items-center gap-1.5 rounded-full pl-2 pr-4 text-[14px] font-semibold text-ink-2 transition hover:bg-card hover:text-ink print:hidden"
      >
        <ArrowLeft size={18} />
        {t.dish.back}
      </button>

      {failed && (
        <div className="mt-10 text-center">
          <p className="text-[17px] font-bold">{t.dish.error}</p>
          <button
            type="button"
            onClick={() => { void dish.refetch(); if (chosen) void detail.refetch() }}
            className="mt-4 inline-flex h-11 items-center gap-2 rounded-full bg-ink px-5 font-semibold text-on-ink"
          >
            <RotateCcw size={16} />
            {t.results.retry}
          </button>
        </div>
      )}

      {data && chosen && (
        <>
          <div className="mt-3 grid gap-6 lg:grid-cols-[1.1fr_1fr] lg:gap-10">
            <div className="aspect-[4/3] overflow-hidden rounded-card bg-fill elev-card md:aspect-[16/9] lg:aspect-auto lg:min-h-[440px]">
              <Photo key={chosen.id} src={chosen.photo} alt={`${name(data)} ${chosen.title}`} sizes="(min-width: 1024px) 620px, 100vw" eager />
            </div>
            <div className="flex min-w-0 flex-col">
              <h1 className="text-balance text-[42px] font-extrabold leading-[1.05] tracking-tight md:text-[56px]">{name(data)}</h1>
              <p className="mt-2 text-[18px] text-ink-2">{other(data)}</p>
              <DishActions id={data.id} title={name(data)} />
              {data.taste.length > 0 && <TasteTags tastes={data.taste} />}
              <div className="my-6 flex divide-x divide-line">
                <Fact
                  label={t.dish.perServing}
                  value={<>{chosen.serving.kcal} <span className="text-[14px] font-semibold text-ink-2">kcal</span></>}
                  href="#nutrition"
                />
                <Fact
                  label={t.dish.time}
                  value={t.results.minutes(chosen.minutes)}
                  sub={recipe?.id === chosen.id && chosen.minutes < 240 && recipe.time.waiting_minutes > 0
                    ? t.dish.timeSplit(recipe.time.active_minutes, recipe.time.waiting_minutes) : undefined}
                />
                <Fact label={t.dish.serves} value={chosen.servings ? t.dish.people(chosen.servings) : t.dish.unknown} />
              </div>
              {chosen.diet && (
                <p className="-mt-3 mb-5 flex items-start gap-1.5 text-[13px] leading-snug text-ink-2">
                  <Leaf size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                  {t.dish.dietNote(t.diets[chosen.diet])}
                </p>
              )}
              <div className="mt-auto print:hidden">
                <RecipePicker dish={data} chosen={chosen} />
              </div>
            </div>
          </div>
          {recipe ? (
            <>
              <div className="mt-8 grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:mt-12 lg:grid-cols-[minmax(0,1fr)_400px]">
                <div className="grid min-w-0 gap-5">
                  <Ingredients recipe={recipe} />
                  <Method recipe={recipe} onCook={cook.open} />
                </div>
                <div className="min-w-0 lg:sticky lg:top-[88px]">
                  <NutritionCard key={recipe.id} recipe={recipe} />
                </div>
              </div>
              <DishMap zh={data.zh} />
              <LooksAlike recipe={recipe} />
              {cook.step != null && (
                <CookMode recipe={recipe} dish={name(data)} step={cook.step} onStep={cook.go} onClose={cook.close} />
              )}
            </>
          ) : detail.isPending && (
            <div className="mt-8 grid gap-5 lg:mt-12 lg:grid-cols-[minmax(0,1fr)_400px]">
              <div className="skeleton h-96 rounded-card" />
              <div className="skeleton h-96 rounded-card" />
            </div>
          )}
        </>
      )}
      {dish.isPending && <Skeleton />}
    </div>
  )
}
