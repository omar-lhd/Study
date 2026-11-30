import assert from 'node:assert/strict'
import test from 'node:test'
import { isCompletablePlannerItem, normalizePlannerColor, normalizePlannerDetails, normalizePlannerTitle } from './validation.ts'

test('planner titles are trimmed and bounded', () => {
  assert.equal(normalizePlannerTitle('  Algebra   revision ', 80), 'Algebra revision')
  assert.throws(() => normalizePlannerTitle(' ', 80), /TITLE_INVALID/)
  assert.throws(() => normalizePlannerTitle('x'.repeat(81), 80), /TITLE_INVALID/)
})

test('planner colors only accept six-digit hex values', () => {
  assert.equal(normalizePlannerColor('#A0B1C2'), '#a0b1c2')
  assert.throws(() => normalizePlannerColor('blue'), /COLOR_INVALID/)
})

test('only actionable planner item types can be completed', () => {
  assert.equal(isCompletablePlannerItem('task'), true)
  assert.equal(isCompletablePlannerItem('homework'), true)
  assert.equal(isCompletablePlannerItem('lesson'), false)
  assert.equal(isCompletablePlannerItem('exam'), false)
})

test('planner details are normalized and bounded', () => {
  assert.equal(normalizePlannerDetails('  Read chapter 2\\r\\nSolve exercises  '), 'Read chapter 2\\nSolve exercises')
  assert.equal(normalizePlannerDetails('   '), '')
  assert.throws(() => normalizePlannerDetails('x'.repeat(5001)), /DETAILS_INVALID/)
})
