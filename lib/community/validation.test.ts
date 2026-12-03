import assert from 'node:assert/strict'
import test from 'node:test'
import { validateChallengeDetails, validateTeamDetails } from './validation.ts'

test('team details are trimmed and bounded', () => {
  assert.deepEqual(validateTeamDetails({ name: '  Focus crew ', description: '  Quiet study  ' }), {
    name: 'Focus crew',
    description: 'Quiet study',
  })
  assert.throws(() => validateTeamDetails({ name: 'x', description: '' }), /TEAM_DETAILS_INVALID/)
  assert.throws(() => validateTeamDetails({ name: 'valid', description: 'x'.repeat(601) }), /TEAM_DETAILS_INVALID/)
})

test('challenge dates must be valid and ordered', () => {
  assert.deepEqual(validateChallengeDetails({
    title: '  Weekly focus ',
    description: '  Keep each other accountable ',
    startsAt: '2026-12-03T09:00:00.000Z',
    endsAt: '2026-12-10T09:00:00.000Z',
  }), {
    title: 'Weekly focus',
    description: 'Keep each other accountable',
    startsAt: '2026-12-03T09:00:00.000Z',
    endsAt: '2026-12-10T09:00:00.000Z',
  })
  assert.throws(() => validateChallengeDetails({
    title: 'x', description: '', startsAt: '2026-12-03T00:00:00Z', endsAt: '2026-12-04T00:00:00Z',
  }), /CHALLENGE_DETAILS_INVALID/)
  assert.throws(() => validateChallengeDetails({
    title: 'Valid title', description: '', startsAt: 'not-a-date', endsAt: '2026-12-04T00:00:00Z',
  }), /CHALLENGE_DETAILS_INVALID/)
  assert.throws(() => validateChallengeDetails({
    title: 'Valid title', description: '', startsAt: '2026-12-04T00:00:00Z', endsAt: '2026-12-03T00:00:00Z',
  }), /CHALLENGE_DETAILS_INVALID/)
})
