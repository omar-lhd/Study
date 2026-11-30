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


export function normalizeGoalTitle(value: string) {
  const title = value.trim().replace(/\s+/g, ' ')
  if (!title || title.length > 120) throw new Error('GOAL_TITLE_INVALID')
  return title
}

export function normalizeGoalDescription(value: string) {
  const description = value.replace(/\r\n?/g, '\n').trim()
  if (description.length > 2000) throw new Error('GOAL_DESCRIPTION_INVALID')
  return description
}

export function normalizeGoalTargetDate(value: string | null) {
  if (!value) return null
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('GOAL_DATE_INVALID')
  const date = new Date(`${value}T00:00:00.000Z`)
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new Error('GOAL_DATE_INVALID')
  return value
}
