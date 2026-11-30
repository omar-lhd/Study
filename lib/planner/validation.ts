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

export function normalizePlannerDetails(value: string) {
  const details = value.replace(/\r\n?/g, '\n').trim()
  if (details.length > 5000) throw new Error('DETAILS_INVALID')
  return details
}
