import { cloudRest, getValidCloudSession, readCloudSession } from '@/lib/chats/cloud-client'
import { createLocalSessionsRepository, localSessionsRepository } from './local-repository'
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

const userRepositories = new Map<string, SessionsRepository>()
function repositoryForUser(userId: string): SessionsRepository {
  const existing = userRepositories.get(userId)
  if (existing) return existing
  const prefix = 'psc:study-sessions:user:' + userId
  const repository = createLocalSessionsRepository(prefix + ':v1', prefix + ':personal:v1')
  userRepositories.set(userId, repository)
  return repository
}

async function saveRemoteSnapshot(session: StudySession) {
  await cloudRest<boolean>('rpc/save_personal_study_session', {
    method: 'POST',
    body: JSON.stringify({
      p_session_id: session.id,
      p_session_data: session,
      p_updated_at: new Date(session.updatedAt).toISOString(),
    }),
  })
}

/**
 * Local-first account-scoped repository. Each signed-in account gets separate
 * browser storage, and the server row is the durable cross-device snapshot.
 * Device-only focus/status preferences remain local to that account/device.
 */
export const cloudSessionsRepository: SessionsRepository = {
  async list() {
    let session
    try {
      session = await getValidCloudSession()
    } catch (error) {
      // Never silently downgrade an authenticated account to device-only data.
      if (readCloudSession()) throw error
      return localSessionsRepository.list()
    }

    const repository = repositoryForUser(session.user.id)
    const local = await repository.list()
    try {
      const rows = await cloudRest<RemoteSessionRow[]>(
        'personal_study_sessions?select=session_id,session_data&order=updated_at.desc',
      )
      const remote = rows
        .map(row => isStudySession(row.session_data) && row.session_data.id === row.session_id ? row.session_data : null)
        .filter((item): item is StudySession => item !== null)
      const merged = mergePersonalSessions(local, remote)
      await Promise.all(merged.map(item => repository.saveSession(item)))
      const remoteById = new Map(remote.map(item => [item.id, item]))
      await Promise.all(merged
        .filter(item => !remoteById.has(item.id) || item.updatedAt > (remoteById.get(item.id)?.updatedAt ?? 0))
        .map(item => saveRemoteSnapshot(item).catch(() => {})))
      return merged
    } catch (error) {
      // Surface cloud failures to the UI; returning local data as if it were
      // synchronized makes cross-device persistence appear to work when it did not.
      throw error
    }
  },

  async saveSession(session) {
    let auth
    try {
      auth = await getValidCloudSession()
    } catch (error) {
      if (readCloudSession()) throw error
      await localSessionsRepository.saveSession(session)
      return
    }
    const repository = repositoryForUser(auth.user.id)
    await repository.saveSession(session)
    try {
      await saveRemoteSnapshot(session)
    } catch (error) {
      // Keep the account-scoped local copy, but report that cloud sync failed.
      throw error
    }
  },

  async loadPersonal() {
    try {
      const auth = await getValidCloudSession()
      return repositoryForUser(auth.user.id).loadPersonal()
    } catch (error) {
      if (readCloudSession()) throw error
      return localSessionsRepository.loadPersonal()
    }
  },

  async savePersonal(sessionId: string, state: PersonalState) {
    try {
      const auth = await getValidCloudSession()
      await repositoryForUser(auth.user.id).savePersonal(sessionId, state)
    } catch (error) {
      if (readCloudSession()) throw error
      await localSessionsRepository.savePersonal(sessionId, state)
    }
  },

  subscribe(onExternalChange) {
    const storage = (event: StorageEvent) => {
      if (event.key?.startsWith('psc:study-sessions:user:') || event.key === null) onExternalChange()
    }
    window.addEventListener('storage', storage)
    window.addEventListener('focus', onExternalChange)
    window.addEventListener('online', onExternalChange)
    const poll = window.setInterval(onExternalChange, 30_000)
    return () => {
      window.removeEventListener('storage', storage)
      window.removeEventListener('focus', onExternalChange)
      window.removeEventListener('online', onExternalChange)
      window.clearInterval(poll)
    }
  },
}
