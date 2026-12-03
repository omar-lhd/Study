import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeGoalDescription, normalizeGoalTargetDate, normalizeGoalTitle } from './validation.ts'

test('normalizes goal titles and rejects blank or oversized values', () => {
  assert.equal(normalizeGoalTitle('  Revise   algebra  '), 'Revise algebra')
  assert.throws(() => normalizeGoalTitle('  '))
  assert.throws(() => normalizeGoalTitle('x'.repeat(121)))
})

test('normalizes goal descriptions and enforces the storage limit', () => {
  assert.equal(normalizeGoalDescription(' first\r\nsecond '), 'first\nsecond')
  assert.throws(() => normalizeGoalDescription('x'.repeat(2001)))
})

test('accepts valid date-only goals and rejects invalid calendar dates', () => {
  assert.equal(normalizeGoalTargetDate('2026-12-01'), '2026-12-01')
  assert.equal(normalizeGoalTargetDate(null), null)
  assert.throws(() => normalizeGoalTargetDate('2026-02-30'))
  assert.throws(() => normalizeGoalTargetDate('tomorrow'))
})
