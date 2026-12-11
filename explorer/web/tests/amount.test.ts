import { describe, expect, it } from 'vitest'
import type { Ingredient } from '../src/api'
import { amount, count, tidy, weight } from '../src/lib/amount'
import { suggest } from '../src/lib/fridge'

const line = (raw: string, quantity: number | null, unit: string, grams: number | null = null): Ingredient =>
  ({ raw, label: raw.split(' ')[0], name: raw.split(' ')[0], en: 'x', role: 'main', quantity, unit, grams, note: null, nutrition: null })

describe('amounts', () => {
  it('write spoons and pieces as fractions', () => {
    expect(count(0.5)).toBe('½')
    expect(count(1.5)).toBe('1½')
    expect(count(1 / 3)).toBe('⅓')
    expect(count(0.999)).toBe('1')
    expect(count(2.4)).toBe('2.4')
  })
  it('round weights to whole grams', () => {
    expect(weight(37.5)).toBe('38')
    expect(weight(3.75)).toBe('3.8')
    expect(amount(line('鮮蚵 200公克', 200, '公克', 200), 'zh')).toEqual({ text: '200 g' })
  })
  it('name units in the reader’s language, with the weight beside them', () => {
    const eggs = line('雞蛋 2顆', 2, '顆', 110)
    expect(amount(eggs, 'zh')).toEqual({ text: '2 顆', grams: '110 g' })
    expect(amount(eggs, 'en')).toEqual({ text: '2', grams: '110 g' })
    expect(amount(line('米酒 1/2大匙', 0.5, '大匙', 7.5), 'en').text).toBe('½ tbsp')
    expect(amount(line('水 2碗', 2, '碗'), 'en').text).toBe('2 bowls')
    expect(amount(line('牛肉 1斤', 1, '斤', 600), 'en').text).toBe('600 g')
  })
  it('keep ranges and loose amounts', () => {
    expect(amount(line('扁魚干 4～5片', 4.5, '片'), 'zh').text).toBe('4–5 片')
    expect(amount(line('鹽 少許', null, '少許'), 'zh').text).toBe('少許')
    expect(amount(line('鹽 少許', null, '少許'), 'en').text).toBe('a pinch')
  })
  it('drop a temperature that was read as part of the unit', () => {
    expect(amount(line('高湯 70°C 380cc', 380, '°C 380cc'), 'zh').text).toBe('380 ml')
  })
})

describe('method text', () => {
  it('gets full-width punctuation, numbers stay as they are', () => {
    expect(tidy('鮮蚵洗淨瀝乾;小白菜洗淨切段,備用。')).toBe('鮮蚵洗淨瀝乾；小白菜洗淨切段，備用。')
    expect(tidy('比例1:1,拌勻')).toBe('比例1：1，拌勻')
  })
})

describe('fridge suggestions', () => {
  const names = [{ zh: '雞蛋', en: 'egg' }, { zh: '蛋餅皮', en: 'egg crepe wrapper' }, { zh: '雞肉', en: 'chicken' }]
  it('match either language and leave out what is already there', () => {
    expect(suggest('egg', names, []).map((n) => n.zh)).toEqual(['雞蛋', '蛋餅皮'])
    expect(suggest('蛋', names, ['雞蛋']).map((n) => n.zh)).toEqual(['蛋餅皮'])
  })
})
