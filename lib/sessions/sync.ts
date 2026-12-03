import type { StudySession } from './types'

export function mergePersonalSessions(local: StudySession[], remote: StudySession[]): StudySession[] {
  const merged = new Map<string, StudySession>()
  for (const session of [...local, ...remote]) {
    const current = merged.get(session.id)
    if (!current || session.updatedAt > current.updatedAt) merged.set(session.id, session)
  }
  return [...merged.values()].sort((a, b) => b.createdAt - a.createdAt)
}
