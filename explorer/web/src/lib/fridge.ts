// The fridge page: common ingredients to tap, and the list kept in the URL (?have=雞蛋,蝦子).
import type { Name } from '../api'

export const picks: Record<'meat' | 'egg' | 'staple' | 'veg', Name[]> = {
  meat: [
    { zh: '豬肉', en: 'pork' }, { zh: '雞肉', en: 'chicken' }, { zh: '牛肉', en: 'beef' }, { zh: '蝦', en: 'shrimp' },
    { zh: '魚', en: 'fish' }, { zh: '蚵仔', en: 'oyster' },
  ],
  egg: [{ zh: '雞蛋', en: 'egg' }, { zh: '豆腐', en: 'tofu' }, { zh: '豆干', en: 'dried tofu' }, { zh: '花生', en: 'peanut' }],
  staple: [
    { zh: '白飯', en: 'cooked rice' }, { zh: '白米', en: 'rice' }, { zh: '糯米', en: 'glutinous rice' }, { zh: '油麵', en: 'yellow noodles' },
    { zh: '米粉', en: 'rice vermicelli' }, { zh: '地瓜粉', en: 'sweet potato starch' }, { zh: '麵粉', en: 'flour' },
  ],
  veg: [
    { zh: '高麗菜', en: 'cabbage' }, { zh: '香菇', en: 'shiitake' }, { zh: '紅蘿蔔', en: 'carrot' }, { zh: '豆芽菜', en: 'bean sprouts' },
    { zh: '韭菜', en: 'garlic chives' }, { zh: '竹筍', en: 'bamboo shoot' }, { zh: '白蘿蔔', en: 'daikon' },
    { zh: '芋頭', en: 'taro' }, { zh: '番茄', en: 'tomato' },
  ],
}

export const readHave = (params: URLSearchParams) =>
  [...new Set((params.get('have') ?? '').split(',').map((w) => w.trim()).filter(Boolean))]

export const fridgeHref = (have: string[]) => (have.length ? `/fridge?${new URLSearchParams({ have: have.join(',') })}` : '/fridge')

/** Names that match what is being typed, in either language: those that start with it first, then shorter ones. */
export function suggest(typed: string, names: Name[], have: string[], limit = 6): Name[] {
  const q = typed.trim().toLowerCase()
  if (!q) return []
  const rank = (n: Name) => {
    const at = n.zh.startsWith(typed.trim()) || n.en.toLowerCase().startsWith(q) ? 0 : 1
    return at * 100 + n.zh.length
  }
  return names
    .filter((n) => (n.zh.includes(typed.trim()) || n.en.toLowerCase().includes(q)) && !have.includes(n.zh))
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, limit)
}
