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


/** Convert a browser datetime-local value to UTC without accepting Date's rollover of invalid input. */
export function normalizePlannerDateTime(value: string | null) {
  if (value === null || value.trim() === '') return null
  const input = value.trim()
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(input)
  if (!match) throw new Error('DATETIME_INVALID')

  const [, yearText, monthText, dayText, hourText, minuteText, secondText = '0', millisecondText = '0'] = match
  const year = Number(yearText)
  const month = Number(monthText)
  const day = Number(dayText)
  const hour = Number(hourText)
  const minute = Number(minuteText)
  const second = Number(secondText)
  const millisecond = Number(millisecondText.padEnd(3, '0'))
  const calendarDate = new Date(Date.UTC(year, month - 1, day))

  if (
    calendarDate.getUTCFullYear() !== year ||
    calendarDate.getUTCMonth() !== month - 1 ||
    calendarDate.getUTCDate() !== day ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) throw new Error('DATETIME_INVALID')

  const date = new Date(year, month - 1, day, hour, minute, second, millisecond)
  if (
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day ||
    date.getHours() !== hour ||
    date.getMinutes() !== minute ||
    date.getSeconds() !== second
  ) throw new Error('DATETIME_INVALID')

  return date.toISOString()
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
