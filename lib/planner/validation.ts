export type PlannerItemType = 'lesson' | 'task' | 'homework' | 'exam'

const HEX_COLOR = /^#[0-9a-f]{6}$/i

export function normalizePlannerTitle(value: string, maximum: number) {
  const title = value.trim().replace(/\s+/g, ' ')
  if (!title || title.length > maximum) throw new Error('TITLE_INVALID')
  return title
}

export function normalizePlannerColor(value: string) {
  if (!HEX_COLOR.test(value)) throw new Error('COLOR_INVALID')
  return value.toLowerCase()
}

export function isCompletablePlannerItem(type: PlannerItemType) {
  return type === 'task' || type === 'homework'
}
