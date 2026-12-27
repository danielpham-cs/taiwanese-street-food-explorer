// Words for the server's language-neutral explanations: the chips read from a query, and why each result
// was found.
import type { Chip, Name, Reason, Result } from '../api'
import type { Dict } from '../i18n/zh'

type Words = { t: Dict; name: (item: Name) => string; list: (items: string[]) => string }

export function chipLabel(chip: Chip, { t, name }: Words): string {
  switch (chip.type) {
    case 'group': return t.chip.group(t.groups[chip.value] ?? chip.value)
    case 'ing': return t.chip.ing(name(chip.value))
    case 'taste': return t.chip.taste(t.tastes[chip.value] ?? chip.value)
    case 'category': return t.chip.category(t.categories[chip.value] ?? chip.value)
    case 'seafood': return t.chip.seafood()
    case 'exclude': return t.chip.exclude(chip.value)
    case 'diet': return t.chip.diet(chip.value)
    case 'no_pungent': return t.chip.no_pungent()
    default: return t.chip[chip.type](chip.value)
  }
}

export function reasonText(reason: Reason, { t, name, list }: Words): string {
  if (reason.kind === 'similarity') return `${t.why.sim[reason.signal]} · ${t.why.simDetail(reason.top)}`
  if (reason.kind === 'ingredient') {
    return t.why.shares + list(reason.matches.map((m) =>
      m.group ? t.groups[m.group] + t.paren(list(m.names.map(name))) : list(m.names.map(name))))
  }
  if (reason.kind === 'taste') return t.why.taste + list(reason.tags.map((tag) => t.tastes[tag.tag] ?? tag.tag))
  switch (reason.type) {
    case 'seafood': return t.why.meets + t.cond.seafood(list(reason.actual.map(name)))
    case 'category': return t.why.meets + t.cond.category(t.categories[reason.value] ?? reason.value)
    case 'exclude': return t.why.meets + t.cond.exclude(list(reason.value))
    case 'include': return t.why.meets + t.cond.include(list(reason.value))
    case 'diet': return t.why.meets + t.cond.diet(reason.actual)
    case 'no_pungent': return t.why.meets + t.cond.no_pungent()
    default: return t.why.meets + t.cond[reason.type](reason.value, reason.actual)
  }
}

/** The one short line a result card shows: what the person asked for that this dish has, else how it matched. */
export function shortReason(result: Result, words: Words): string | null {
  const { t, name, list } = words
  const ingredients = result.reasons.find((r) => r.kind === 'ingredient')
  if (ingredients?.kind === 'ingredient') {
    const names = ingredients.matches.map((m) => (m.group ? t.groups[m.group] : name(m.names[0])))
    return t.chip.ing(list(names))
  }
  const taste = result.reasons.find((r) => r.kind === 'taste')
  if (taste?.kind === 'taste') return list(taste.tags.map((tag) => t.tastes[tag.tag] ?? tag.tag))
  const seafood = result.reasons.find((r) => r.kind === 'condition' && r.type === 'seafood')
  if (seafood?.kind === 'condition' && seafood.type === 'seafood') return t.chip.ing(list(seafood.actual.slice(0, 3).map(name)))
  const looks = result.reasons.find((r) => r.kind === 'similarity' && r.signal === 'photo→photo')
  if (looks) return t.why.short.looks
  if (result.reasons.some((r) => r.kind === 'condition')) return t.why.short.fits
  if (result.reasons.some((r) => r.kind === 'similarity')) return t.why.short.text
  return null
}
