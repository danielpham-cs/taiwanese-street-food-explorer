// Cook mode reads two things out of a step's text: the times it asks for, so each can start a timer, and the
// ingredients it uses, so their amounts sit under the step. Both are text matching, so both can miss.
import type { Ingredient } from '../api'
import type { Lang } from '../i18n'

export type Duration = { seconds: number; label: string }

const UNITS: Record<string, { seconds: number; zh: string; en: string }> = {
  秒: { seconds: 1, zh: '秒', en: 'sec' },
  分鐘: { seconds: 60, zh: '分鐘', en: 'min' },
  小時: { seconds: 3600, zh: '小時', en: 'hr' },
  鐘頭: { seconds: 3600, zh: '小時', en: 'hr' },
}
// "煮約10分鐘", "5～6分鐘", "20-30分鐘", "10至15分鐘", "2.5小時", "半分鐘". A bare 分 is left alone: "七分熟",
// "7分滿" are doneness and fullness, not minutes.
const TIME = /(\d+(?:\.\d+)?|半)\s*(?:[~～\-－–至到]\s*(\d+(?:\.\d+)?))?\s*個?(秒|分鐘|小時|鐘頭)/g

const number = (text: string) => (text === '半' ? 0.5 : Number(text))

/** The times a step asks for, once each. A range times its shorter end: check then, and give it longer if it needs it. */
export function durations(step: string, lang: Lang): Duration[] {
  const found: Duration[] = []
  for (const match of step.matchAll(TIME)) {
    const unit = UNITS[match[3]]
    const low = number(match[1])
    const high = match[2] ? Number(match[2]) : undefined
    const seconds = Math.round(low * unit.seconds)
    if (!seconds || found.some((d) => d.seconds === seconds)) continue
    const amount = high && high > low ? `${low}${lang === 'en' ? '–' : '～'}${high}` : String(low)
    found.push({ seconds, label: lang === 'en' ? `${amount} ${unit.en}` : `${amount} ${unit.zh}` })
  }
  return found
}

/** 1:05:09, 4:30, 0:45 */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const pad = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`
}

// "作法1的熟牛肉塊" and "作法1的薑碎、紅蔥碎" are things an earlier step already made: their amounts were used there.
const PREPARED = /作法\s*\d+中?的[^、，,。；;\d和及與並再加放]{1,6}(?:、[^、，,。；;\d和及與並再加放]{1,6})*/g
// how a step names a cut of what the list names: 薑片 → 薑, 蒜仁 → 蒜, 紅蔥頭 → 紅蔥; and without its size: 大塊臭豆腐 → 臭豆腐
const CUT = /(?:片|段|末|絲|丁|碎|塊|條|泥|粒|仁|頭|瓣)$/
const SIZE = /^(?:大塊|小塊|大朵|小朵|新鮮)/
// These one-character names hide inside other words (泡水, 水分, 醬油, 米酒, 蝦米), so they count only where the
// step names them on their own: "加入200㏄的水", "加水拌勻". 蔥, 薑, 蒜 and the like count anywhere: 蔥花, 薑末.
const HIDES = new Set(['水', '油', '米', '酒', '飯', '蝦'])
const ALONE_BEFORE = /[、，,。；;：:（(）)的入加和及與或㏄cC\s\d]|^$/
const IN_A_WORD_AFTER = /[分份餃煮果晶蒸酒米仁皮腸醋粉乾]/

/** The recipe's ingredients a step names, in the order the list gives them. */
export function usedIn(step: string, ingredients: Ingredient[]): Ingredient[] {
  const text = step.replace(PREPARED, (m) => '\u0000'.repeat(m.length))
  type Span = { at: number; end: number; line: number }
  const spans: Span[] = []
  ingredients.forEach((line, index) => {
    if (line.role === 'tool') return
    const words = new Set([line.label, line.name].flatMap((word) => [word, word.replace(CUT, ''), word.replace(SIZE, '')]))
    for (const word of words) {
      if (!word) continue
      for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + 1)) {
        const end = at + word.length
        if (HIDES.has(word) && !(ALONE_BEFORE.test(text.slice(at - 1, at)) && !IN_A_WORD_AFTER.test(text.slice(end, end + 1)))) continue
        spans.push({ at, end, line: index })
      }
    }
  })
  // the longest name wins where two overlap: 香油, not 油
  spans.sort((a, b) => b.end - b.at - (a.end - a.at))
  const taken: Span[] = []
  for (const span of spans) {
    if (!taken.some((t) => span.at < t.end && t.at < span.end)) taken.push(span)
  }
  const used = new Set(taken.map((span) => span.line))
  return ingredients.filter((_, index) => used.has(index))
}
