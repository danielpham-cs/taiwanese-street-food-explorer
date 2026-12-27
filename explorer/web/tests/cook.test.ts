import { describe, expect, it } from 'vitest'
import type { Ingredient } from '../src/api'
import { clock, durations, usedIn } from '../src/lib/cook'

const line = (label: string, name = label, role: Ingredient['role'] = 'main'): Ingredient => ({
  raw: label, label, name, en: name, role, grams: null, quantity: null, unit: null, note: null, nutrition: null,
})

describe('durations', () => {
  it('finds each time a step names, once', () => {
    const step = '作法4轉中火，烹煮15分鐘後熄火，鍋蓋先不要打開，燜約10分鐘，使紅豆更為鬆軟可口。'
    expect(durations(step, 'zh')).toEqual([{ seconds: 900, label: '15 分鐘' }, { seconds: 600, label: '10 分鐘' }])
    expect(durations('靜置鬆弛5分鐘，兩手拿起麵條向兩端往外輕拉，最後，再靜置鬆弛5分鐘', 'zh')).toHaveLength(1)
  })
  it('times the shorter end of a range', () => {
    expect(durations('煮約5－6分鐘至水重新滾沸。', 'zh')).toEqual([{ seconds: 300, label: '5～6 分鐘' }])
    expect(durations('泡水2～4小時後', 'en')).toEqual([{ seconds: 7200, label: '2–4 hr' }])
    expect(durations('燜10至15分鐘', 'zh')[0].seconds).toBe(600)
  })
  it('reads seconds, half minutes and decimals', () => {
    expect(durations('攪打約30秒，濾渣即成醃汁。醃漬8小時後', 'zh').map((d) => d.seconds)).toEqual([30, 28800])
    expect(durations('以小火煮約半分鐘。', 'zh')[0].seconds).toBe(30)
    expect(durations('以小火煮約1.5小時', 'zh')[0].seconds).toBe(5400)
  })
  it('leaves doneness and fullness alone', () => {
    expect(durations('炸至七分熟，倒入7分滿，切成3公分小段', 'zh')).toEqual([])
  })
})

describe('clock', () => {
  it('counts down in minutes and seconds, with hours when there are any', () => {
    expect(clock(45)).toBe('0:45')
    expect(clock(900)).toBe('15:00')
    expect(clock(3909)).toBe('1:05:09')
    expect(clock(0.2)).toBe('0:01')
  })
})

describe('usedIn', () => {
  it('finds the ingredients a step names, by a cut of them too', () => {
    const list = [line('熟牛肉'), line('薑', '薑', 'seasoning'), line('紅蔥頭'), line('蒜仁', '蒜'), line('柱候醬'), line('牛骨高湯', '高湯', 'liquid')]
    const step = '熱一鍋，加少許沙拉油，放入作法1的薑碎、紅蔥碎、蒜末炒約1分鐘，再放入柱候醬、作法1的熟牛肉塊，以小火炒約3分鐘，最後加入米酒與牛骨高湯。'
    // what step 1 already cut up isn't counted again
    expect(usedIn(step, list).map((x) => x.label)).toEqual(['柱候醬', '牛骨高湯'])
    expect(usedIn('將熟牛肉切成小塊；薑洗淨後去皮並拍碎；紅蔥頭去皮切碎；蒜仁切成細末狀備用。', list).map((x) => x.label))
      .toEqual(['熟牛肉', '薑', '紅蔥頭', '蒜仁'])
  })
  it('counts water and oil only where the step means them', () => {
    const list = [line('花生'), line('水', '水', 'liquid'), line('油', '食用油', 'seasoning'), line('醬油', '醬油', 'seasoning')]
    expect(usedIn('花生洗淨，泡水4小時，瀝乾水分', list).map((x) => x.label)).toEqual(['花生'])
    expect(usedIn('加入200㏄的水與醬油煮滾', list).map((x) => x.label)).toEqual(['水', '醬油'])
  })
  it('matches a name written without its size, and never a tool', () => {
    const list = [line('大塊臭豆腐'), line('蒸籠', '蒸籠', 'tool')]
    expect(usedIn('臭豆腐洗淨，放入蒸籠', list).map((x) => x.label)).toEqual(['大塊臭豆腐'])
  })
})
