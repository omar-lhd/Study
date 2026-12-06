import { cloudRest } from '@/lib/chats/cloud-client'
import { isCompletablePlannerItem, normalizeGoalDescription, normalizeGoalTargetDate, normalizeGoalTitle, normalizePlannerColor, normalizePlannerDateTime, normalizePlannerDetails, normalizePlannerTitle, type PlannerItemType } from './validation'

export interface AcademicSubject {
  id: string
  title: string
  stage: string
  description: string
  color: string
  position: number
}

export interface AcademicChapter {
  id: string
  subject_id: string
  title: string
  description: string
  position: number
}

export interface PlannerItem {
  id: string
  subject_id: string | null
  chapter_id: string | null
  item_type: PlannerItemType
  status: 'pending' | 'in_progress' | 'completed'
  priority: 'low' | 'normal' | 'high' | 'urgent'
  category: string
  remind_at: string | null
  title: string
  details: string
  due_at: string | null
  completed_at: string | null
  estimated_minutes: number | null
  subject: Pick<AcademicSubject, 'title' | 'color'> | null
  chapter: Pick<AcademicChapter, 'title'> | null
}

export async function loadPlanner() {
  const [subjects, chapters, items] = await Promise.all([
    cloudRest<AcademicSubject[]>('academic_subjects?select=id,title,stage,description,color,position&order=position.asc,created_at.asc'),
    cloudRest<AcademicChapter[]>('academic_chapters?select=id,subject_id,title,description,position&order=position.asc,created_at.asc'),
    cloudRest<PlannerItem[]>(
      'academic_planner_items?select=id,subject_id,chapter_id,item_type,status,priority,category,remind_at,title,details,due_at,completed_at,estimated_minutes,subject:academic_subjects(title,color),chapter:academic_chapters(title)&order=due_at.asc.nullslast,created_at.desc',
    ),
  ])
  return { subjects, chapters, items }
}

export async function createSubject(input: { title: string; stage: string; description: string; color: string; position: number }) {
  return cloudRest<AcademicSubject[]>('academic_subjects', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      title: normalizePlannerTitle(input.title, 80),
      stage: input.stage.trim().slice(0, 80),
      description: normalizePlannerDetails(input.description).slice(0, 1000),
      color: normalizePlannerColor(input.color),
      position: input.position,
    }),
  })
}

export async function updateSubject(subjectId: string, input: { title: string; stage: string; description: string; color: string; position: number }) {
  return cloudRest<AcademicSubject[]>(`academic_subjects?id=eq.${encodeURIComponent(subjectId)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      title: normalizePlannerTitle(input.title, 80),
      stage: input.stage.trim().slice(0, 80),
      description: normalizePlannerDetails(input.description).slice(0, 1000),
      color: normalizePlannerColor(input.color),
      position: input.position,
    }),
  })
}

export async function createChapter(input: { subjectId: string; title: string; description: string; position: number }) {
  return cloudRest<AcademicChapter[]>('academic_chapters', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      subject_id: input.subjectId,
      title: normalizePlannerTitle(input.title, 120),
      description: normalizePlannerDetails(input.description).slice(0, 2000),
      position: input.position,
    }),
  })
}

export async function updateChapter(chapterId: string, input: { title: string; description: string; position: number }) {
  return cloudRest<AcademicChapter[]>(`academic_chapters?id=eq.${encodeURIComponent(chapterId)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      title: normalizePlannerTitle(input.title, 120),
      description: normalizePlannerDetails(input.description).slice(0, 2000),
      position: input.position,
    }),
  })
}

export async function deleteChapter(chapterId: string) {
  return cloudRest<void>(`academic_chapters?id=eq.${encodeURIComponent(chapterId)}`, { method: 'DELETE' })
}

export async function deleteSubject(subjectId: string) {
  return cloudRest<void>(`academic_subjects?id=eq.${encodeURIComponent(subjectId)}`, {
    method: 'DELETE',
  })
}

export async function createPlannerItem(input: {
  title: string
  itemType: PlannerItemType
  subjectId: string | null
  chapterId?: string | null
  dueAt: string | null
  remindAt?: string | null
  priority?: 'low' | 'normal' | 'high' | 'urgent'
  category?: string
  status?: 'pending' | 'in_progress'
  details?: string
  estimatedMinutes?: number | null
}) {
  return cloudRest<PlannerItem[]>('academic_planner_items', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      title: normalizePlannerTitle(input.title, 180),
      details: normalizePlannerDetails(input.details ?? ''),
      item_type: input.itemType,
      subject_id: input.subjectId,
      chapter_id: input.chapterId ?? null,
      status: input.itemType === 'task' || input.itemType === 'homework' ? input.status ?? 'pending' : 'pending',
      priority: input.priority ?? 'normal',
      category: (input.category ?? '').trim().slice(0, 60),
      remind_at: normalizePlannerDateTime(input.remindAt ?? null),
      due_at: normalizePlannerDateTime(input.dueAt),
      estimated_minutes: input.estimatedMinutes ?? null,
    }),
  })
}

export async function updatePlannerItem(itemId: string, input: {
  title: string
  itemType: PlannerItemType
  subjectId: string | null
  chapterId?: string | null
  dueAt: string | null
  remindAt?: string | null
  priority?: 'low' | 'normal' | 'high' | 'urgent'
  category?: string
  status?: 'pending' | 'in_progress' | 'completed'
  details?: string
  completedAt?: string | null
  estimatedMinutes?: number | null
}) {
  return cloudRest<PlannerItem[]>(`academic_planner_items?id=eq.${encodeURIComponent(itemId)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      title: normalizePlannerTitle(input.title, 180),
      details: normalizePlannerDetails(input.details ?? ''),
      item_type: input.itemType,
      subject_id: input.subjectId,
      chapter_id: input.chapterId ?? null,
      status: input.itemType === 'task' || input.itemType === 'homework' ? input.status ?? (input.completedAt ? 'completed' : 'pending') : 'pending',
      priority: input.priority ?? 'normal',
      category: (input.category ?? '').trim().slice(0, 60),
      remind_at: input.remindAt ? new Date(input.remindAt).toISOString() : null,
      due_at: input.dueAt ? new Date(input.dueAt).toISOString() : null,
      completed_at: (input.status === 'completed' || (!input.status && input.completedAt)) && (input.itemType === 'task' || input.itemType === 'homework') ? input.completedAt ?? new Date().toISOString() : null,
      estimated_minutes: input.estimatedMinutes ?? null,
    }),
  })
}

export async function deletePlannerItem(itemId: string) {
  return cloudRest<void>(`academic_planner_items?id=eq.${encodeURIComponent(itemId)}`, {
    method: 'DELETE',
  })
}

export async function setPlannerItemCompleted(item: PlannerItem, completed: boolean) {
  if (!isCompletablePlannerItem(item.item_type)) throw new Error('ITEM_NOT_COMPLETABLE')
  return cloudRest<PlannerItem[]>(`academic_planner_items?id=eq.${encodeURIComponent(item.id)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ status: completed ? 'completed' : 'pending' }),
  })
}


export interface AcademicGoal {
  id: string
  title: string
  description: string
  target_date: string | null
  completed_at: string | null
}

export async function loadAcademicGoals() {
  return cloudRest<AcademicGoal[]>(
    'academic_study_goals?select=id,title,description,target_date,completed_at&order=completed_at.asc.nullslast,target_date.asc.nullslast,created_at.desc',
  )
}

export async function saveAcademicGoal(input: {
  id?: string
  title: string
  description: string
  targetDate: string | null
}) {
  const body = {
    title: normalizeGoalTitle(input.title),
    description: normalizeGoalDescription(input.description),
    target_date: normalizeGoalTargetDate(input.targetDate),
  }
  if (input.id) {
    return cloudRest<AcademicGoal[]>(`academic_study_goals?id=eq.${encodeURIComponent(input.id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(body),
    })
  }
  return cloudRest<AcademicGoal[]>('academic_study_goals', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(body),
  })
}

export async function setAcademicGoalCompleted(goal: AcademicGoal, completed: boolean) {
  return cloudRest<AcademicGoal[]>(`academic_study_goals?id=eq.${encodeURIComponent(goal.id)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ completed_at: completed ? new Date().toISOString() : null }),
  })
}

export async function deleteAcademicGoal(goalId: string) {
  return cloudRest<void>(`academic_study_goals?id=eq.${encodeURIComponent(goalId)}`, {
    method: 'DELETE',
  })
}
