import { describe, expect, it } from 'vitest'
import type { DishCard, Result } from '../src/api'
import { dishAnswer, namedDish } from '../src/lib/dish-answer'

const dish = (id: string, zh: string, en: string, names: string[] = [zh]): DishCard =>
  ({ id, zh, en, names, category: 'snack', kcal: 400, recipes: 4, minutes: 30, photo: '', recipe: '' })
const dishes = [
  dish('ba-wan-steamed', '肉圓(清蒸)', 'Tainan steamed ba-wan', ['清蒸肉圓', '台南肉圓', '蒸肉圓']),
  dish('ba-wan-fried', '肉圓(油炸)', 'Fried ba-wan', ['油炸肉圓', '炸肉圓', '肉圓']),
  dish('lu-rou-fan', '滷肉飯', 'Braised pork rice', ['滷肉飯', '肉燥飯']),
  dish('beef-soup', '牛肉湯', 'Tainan beef soup'),
  dish('braised-egg', '滷蛋', 'Braised egg'),
  dish('pork-chop-bento', '排骨便當', 'Pork chop bento', ['排骨便當', '排骨飯']),
]
const result = (dishId: string, score: number) => ({ dish: dishId, score }) as Result

describe('the dish a search is about', () => {
  it('knows a dish by any of its names', () => {
    expect(namedDish('兩人份的肉燥飯', dishes)?.id).toBe('lu-rou-fan')
    expect(namedDish('Beef soup with ginger', dishes)?.id).toBe('beef-soup')
    expect(namedDish('外皮酥脆的小吃', dishes)).toBeUndefined()
  })
  it('takes the longest name', () => {
    expect(namedDish('清蒸肉圓', dishes)?.id).toBe('ba-wan-steamed')
    expect(namedDish('肉圓', dishes)?.id).toBe('ba-wan-fried')
  })
  it('shows the dish the query names when it comes first', () => {
    const results = [result('lu-rou-fan', 3.4), result('pork-chop-bento', 3.1)]
    expect(dishAnswer('滷肉飯 兩人份', results, dishes)).toEqual({ dish: dishes[2], why: 'named' })
  })
  it('shows the dish a query is nothing but the name of, wherever it comes', () => {
    const results = [result('pork-chop-bento', 3.1), result('lu-rou-fan', 3.0)]
    expect(dishAnswer('肉燥飯', results, dishes)).toEqual({ dish: dishes[2], why: 'named' })
    expect(dishAnswer(' Beef Soup ', [result('braised-egg', 3), result('beef-soup', 2.9)], dishes)?.dish.id).toBe('beef-soup')
  })
  it('never names a dish that a condition took out of the results', () => {
    expect(dishAnswer('肉燥飯', [result('pork-chop-bento', 3.1), result('braised-egg', 2.9)], dishes)).toBeNull()
  })
  it('shows a dish far ahead of the next one', () => {
    expect(dishAnswer('用醬油滷成褐色的雞蛋', [result('braised-egg', 5.1), result('beef-soup', 1.9)], dishes)?.why).toBe('lead')
  })
  it('shows nothing when the top two are close, or the named dish is not first', () => {
    expect(dishAnswer('便當', [result('pork-chop-bento', 3.1), result('lu-rou-fan', 2.9)], dishes)).toBeNull()
    expect(dishAnswer('有滷蛋的便當', [result('pork-chop-bento', 3.1), result('braised-egg', 2.9)], dishes)).toBeNull()
  })
  it('compares dishes, not recipes of the same dish', () => {
    const recipes = [result('braised-egg', 5.1), result('braised-egg', 4.9), result('beef-soup', 2)]
    expect(dishAnswer('滷得入味', recipes, dishes)?.dish.id).toBe('braised-egg')
  })
})
