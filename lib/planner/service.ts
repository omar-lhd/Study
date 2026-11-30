import { cloudRest } from '@/lib/chats/cloud-client'
import { isCompletablePlannerItem, normalizePlannerColor, normalizePlannerDetails, normalizePlannerTitle, type PlannerItemType } from './validation'

export interface AcademicSubject {
  id: string
  title: string
  color: string
  position: number
}

export interface PlannerItem {
  id: string
  subject_id: string | null
  item_type: PlannerItemType
  title: string
  details: string
  due_at: string | null
  completed_at: string | null
  subject: Pick<AcademicSubject, 'title' | 'color'> | null
}

export async function loadPlanner() {
  const [subjects, items] = await Promise.all([
    cloudRest<AcademicSubject[]>('academic_subjects?select=id,title,color,position&order=position.asc,created_at.asc'),
    cloudRest<PlannerItem[]>(
      'academic_planner_items?select=id,subject_id,item_type,title,details,due_at,completed_at,subject:academic_subjects(title,color)&order=due_at.asc.nullslast,created_at.desc',
    ),
  ])
  return { subjects, items }
}

export async function createSubject(input: { title: string; color: string; position: number }) {
  return cloudRest<AcademicSubject[]>('academic_subjects', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      title: normalizePlannerTitle(input.title, 80),
      color: normalizePlannerColor(input.color),
      position: input.position,
    }),
  })
}

export async function createPlannerItem(input: {
  title: string
  itemType: PlannerItemType
  subjectId: string | null
  dueAt: string | null
  details?: string
}) {
  return cloudRest<PlannerItem[]>('academic_planner_items', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      title: normalizePlannerTitle(input.title, 180),
      details: normalizePlannerDetails(input.details ?? ''),
      item_type: input.itemType,
      subject_id: input.subjectId,
      due_at: input.dueAt ? new Date(input.dueAt).toISOString() : null,
    }),
  })
}

export async function setPlannerItemCompleted(item: PlannerItem, completed: boolean) {
  if (!isCompletablePlannerItem(item.item_type)) throw new Error('ITEM_NOT_COMPLETABLE')
  return cloudRest<PlannerItem[]>(`academic_planner_items?id=eq.${encodeURIComponent(item.id)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ completed_at: completed ? new Date().toISOString() : null }),
  })
}
