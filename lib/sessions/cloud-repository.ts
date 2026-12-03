import { cloudRest, getValidCloudSession } from '@/lib/chats/cloud-client'
import { localSessionsRepository } from './local-repository'
import { mergePersonalSessions } from './sync'
import type { PersonalState, StudySession } from './types'
import type { SessionsRepository } from './repository'

interface RemoteSessionRow {
  session_id: string
  session_data: unknown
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

export const cloudSessionsRepository: SessionsRepository = {
  async list() {
    const local = await localSessionsRepository.list()
    try {
      await getValidCloudSession()
      const rows = await cloudRest<RemoteSessionRow[]>(
        'personal_study_sessions?select=session_id,session_data&order=updated_at.desc',
      )
      const remote = rows
        .map(row => isStudySession(row.session_data) && row.session_data.id === row.session_id ? row.session_data : null)
        .filter((session): session is StudySession => session !== null)
      const merged = mergePersonalSessions(local, remote)
      // Push local-only and newer local edits after merging the remote snapshot.
      await Promise.all(merged.map(session => this.saveSession(session)))
      return merged
    } catch {
      // Preserve the existing device-local behavior while offline, signed out,
      // or before the owner applies the additive account-sync migration.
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
      // Local persistence remains available offline; the next load/save retries.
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
