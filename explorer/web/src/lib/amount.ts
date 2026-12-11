// Ingredient amounts in the reader's language: "1/2大匙" → "½ 大匙" / "½ tbsp".
import type { Ingredient } from '../api'
import type { Lang } from '../i18n'

const GRAMS = new Set(['公克', '克', 'g'])
const LIANG: Record<string, number> = { 斤: 600, 兩: 37.5, 錢: 3.75, 公斤: 1000, kg: 1000 }

const UNIT_EN: Record<string, string> = {
  大匙: 'tbsp', 湯匙: 'tbsp', 小匙: 'tsp', 茶匙: 'tsp', 匙: 'spoon', 杯: 'cup', 碗: 'bowl', 片: 'slice', 大片: 'large slice', 塊: 'piece',
  張: 'sheet', 包: 'pack', 把: 'bunch', 束: 'bundle', 盒: 'box', 罐: 'can', 瓣: 'clove', 支: 'stalk', 枝: 'stalk', 根: 'stalk', 條: 'strip',
  鍋: 'pot', 份: 'portion', 人份: 'portion', 組: 'set', 副: 'set',
  // counters English leaves out: "2 eggs"
  顆: '', 個: '', 粒: '', 朵: '', 隻: '', 尾: '',
}
const SHORT = new Set(['tbsp', 'tsp'])
const LOOSE: Record<string, string> = { 少許: 'a pinch', 適量: 'to taste', 酌量: 'to taste', 數個: 'a few' }

const FRACTIONS: [number, string][] = [[1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [1 / 2, '½'], [2 / 3, '⅔'], [3 / 4, '¾']]

/** Counts and spoonfuls read as fractions, the way a recipe writes them. */
export function count(x: number): string {
  const whole = Math.floor(x + 0.02)
  const rest = x - whole
  if (Math.abs(rest) <= 0.04) return String(whole)
  const near = FRACTIONS.find(([value]) => Math.abs(rest - value) <= 0.045)
  if (near) return (whole ? `${whole}` : '') + near[1]
  return x < 1 ? x.toFixed(2).replace(/0$/, '') : x.toFixed(1).replace(/\.0$/, '')
}

/** Weights: whole grams, one decimal under 10. */
export const weight = (x: number) => (x < 10 ? x.toFixed(1).replace(/\.0$/, '') : String(Math.round(x)))

const RANGE = /(\d+(?:\.\d+)?)\s*[~～-]\s*(\d+(?:\.\d+)?)/

/** The amount to show, and its weight in grams when the amount isn't already one. */
export function amount(line: Ingredient, lang: Lang): { text: string; grams?: string } {
  const unit = (line.unit ?? '').replace(/^°C\s*\d+/, '').trim()
  if (line.quantity == null) return { text: lang === 'en' ? (LOOSE[unit] ?? 'to taste') : unit || '適量' }
  const q = line.quantity
  const inGrams = line.grams == null ? undefined : `${weight(line.grams)} g`
  if (GRAMS.has(unit)) return { text: `${weight(q)} g` }
  if (/c\.?c\.?$/i.test(unit)) return { text: `${weight(q)} ml` }
  if (LIANG[unit] && lang === 'en') return { text: `${weight(q * LIANG[unit])} g` }

  const range = line.raw.match(RANGE)
  const number = range ? `${count(Number(range[1]))}–${count(Number(range[2]))}` : count(q)
  if (lang === 'zh') return { text: `${number} ${unit}`.trim(), grams: inGrams }
  const word = UNIT_EN[unit] ?? ''
  const plural = word && !SHORT.has(word) && q > 1 ? (/(sh|ch|s|x)$/.test(word) ? `${word}es` : `${word}s`) : word
  return { text: [number, plural].filter(Boolean).join(' '), grams: inGrams }
}

/** YTower writes half-width punctuation between Chinese words; full-width reads better. */
export const tidy = (text: string) =>
  text.replace(/([一-鿿）」\d])([,;:])(?=[一-鿿（「\dA-Z])/g, (_, before: string, mark: string) => before + ({ ',': '，', ';': '；', ':': '：' } as Record<string, string>)[mark])
    .replace(/\(/g, '（').replace(/\)/g, '）').replace(/[,;]$/, '。')
