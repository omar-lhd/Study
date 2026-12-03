import { cloudRest, getValidCloudSession } from '@/lib/chats/cloud-client'
import { localSessionsRepository } from './local-repository'
import type { PersonalState, StudySession } from './types'
import type { SessionsRepository } from './repository'

interface RemoteSessionRow {
  session_id: string
  session_data: unknown
  updated_at: string
}

function isStudySession(value: unknown): value is StudySession {
  if (!value || typeof value !== 'object') return false
  const session = value as Partial<StudySession>
  return typeof session.id === 'string'
    && typeof session.title === 'string'
    && typeof session.durationMinutes === 'number'
    && ['scheduled', 'active', 'paused', 'completed', 'canceled'].includes(String(session.status))
    && typeof session.createdAt === 'number'
    && typeof session.updatedAt === 'number'
    && Array.isArray(session.goals)
}

export function mergePersonalSessions(local: StudySession[], remote: StudySession[]): StudySession[] {
  const merged = new Map<string, StudySession>()
  for (const session of [...local, ...remote]) {
    const current = merged.get(session.id)
    if (!current || session.updatedAt > current.updatedAt) merged.set(session.id, session)
  }
  return [...merged.values()].sort((a, b) => b.createdAt - a.createdAt)
}

/**
 * Local-first repository with account-owned cloud sync. The device cache keeps
 * working offline; the database is the durable cross-device source when the
 * additive migration is present. Personal focus/status remains device-local.
 */
export const cloudSessionsRepository: SessionsRepository = {
  async list() {
    const local = await localSessionsRepository.list()
    try {
      await getValidCloudSession()
      const rows = await cloudRest<RemoteSessionRow[]>(
        'personal_study_sessions?select=session_id,session_data,updated_at&order=updated_at.desc',
      )
      const remote = rows
        .map(row => isStudySession(row.session_data) ? row.session_data : null)
        .filter((session): session is StudySession => session !== null)
      const merged = mergePersonalSessions(local, remote)
      await Promise.all(merged.map(session => this.saveSession(session)))
      return merged
    } catch {
      // Offline, unauthenticated, or before the owner applies the migration:
      // preserve the existing device-local experience without losing writes.
      return local
    }
  },

  async saveSession(session) {
    await localSessionsRepository.saveSession(session)
    try {
      await getValidCloudSession()
      await cloudRest<boolean>('rpc/save_personal_study_session', {
        method: 'POST',
        body: JSON.stringify({
          p_session_id: session.id,
          p_session_data: session,
          p_updated_at: new Date(session.updatedAt).toISOString(),
        }),
      })
    } catch {
      // Local persistence is authoritative for offline operation. The next
      // successful load/save retries synchronization.
    }
  },

  loadPersonal: () => localSessionsRepository.loadPersonal(),
  savePersonal: (sessionId: string, state: PersonalState) =>
    localSessionsRepository.savePersonal(sessionId, state),

  subscribe(onExternalChange) {
    const stopLocal = localSessionsRepository.subscribe(onExternalChange)
    const refresh = () => onExternalChange()
    window.addEventListener('focus', refresh)
    window.addEventListener('online', refresh)
    const poll = window.setInterval(refresh, 30_000)
    return () => {
      stopLocal()
      window.removeEventListener('focus', refresh)
      window.removeEventListener('online', refresh)
      window.clearInterval(poll)
    }
  },
}
