import test from 'node:test'
import assert from 'node:assert/strict'
import { mergePersonalSessions } from './sync.ts'
import type { StudySession } from './types'

function session(id: string, updatedAt: number, title = id): StudySession {
  return {
    id, title, subject: '', description: '', durationMinutes: 25,
    visibility: 'private', mode: 'instant', scheduledFor: null,
    status: 'completed', createdAt: updatedAt, startedAt: 1, accumulatedMs: 1500000,
    runningSince: null, endedAt: updatedAt, goals: [], notes: '', updatedAt,
  }
}

test('cloud sync prefers the newest version across devices', () => {
  const merged = mergePersonalSessions([session('a', 10, 'local')], [session('a', 20, 'remote')])
  assert.equal(merged.length, 1)
  assert.equal(merged.at(0)?.title, 'remote')
})

test('cloud sync preserves independent sessions and sorts newest first', () => {
  const merged = mergePersonalSessions([session('older', 5)], [session('newer', 9)])
  assert.deepEqual(merged.map(item => item.id), ['newer', 'older'])
})

test('cloud sync does not overwrite a newer local edit with stale remote data', () => {
  const merged = mergePersonalSessions([session('a', 30, 'latest local')], [session('a', 20, 'stale remote')])
  assert.equal(merged.at(0)?.title, 'latest local')
})
