import test from 'node:test'
import assert from 'node:assert/strict'
import { getLevelProgress, getProgressionLevel, getProgressionRank } from './economy.ts'

test('progression levels use deterministic increasing XP thresholds', () => {
  assert.equal(getProgressionLevel(0), 1)
  assert.equal(getProgressionLevel(99), 1)
  assert.equal(getProgressionLevel(100), 2)
  assert.equal(getProgressionLevel(250), 3)
  assert.equal(getProgressionLevel(3200), 10)
})
test('ranks are based on lifetime XP thresholds', () => {
  assert.equal(getProgressionRank(0), 'newcomer')
  assert.equal(getProgressionRank(250), 'focused')
  assert.equal(getProgressionRank(750), 'scholar')
  assert.equal(getProgressionRank(2000), 'mentor')
  assert.equal(getProgressionRank(5000), 'master')
})
test('level progress is bounded and reports the next milestone', () => {
  const progress = getLevelProgress(150)
  assert.equal(progress.current, 100)
  assert.equal(progress.next, 250)
  assert.ok(Math.abs(progress.progress - 100 / 3) < 1e-9)
  assert.equal(getLevelProgress(99999).progress, 100)
  assert.equal(getLevelProgress(-1).current, 0)
})
