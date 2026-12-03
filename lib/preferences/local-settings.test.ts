import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_LOCAL_APP_SETTINGS, normalizeLocalAppSettings } from './local-settings.ts'

test('settings normalization clamps volume and rejects unknown sound profiles', () => {
  const result = normalizeLocalAppSettings({ sound: { tone: 'unknown', volume: 180 }, focus: { durationMinutes: 75 } })
  assert.equal(result.sound.tone, 'soft')
  assert.equal(result.sound.volume, 100)
  assert.equal(result.focus.durationMinutes, 25)
})

test('settings normalization preserves device labels and explicit notification opt-in', () => {
  const result = normalizeLocalAppSettings({ device: { label: 'Study phone', desktopNotifications: true }, groups: { defaultAccess: 'group' } })
  assert.equal(result.device.label, 'Study phone')
  assert.equal(result.device.desktopNotifications, true)
  assert.equal(result.groups.defaultAccess, 'group')
})

test('invalid stored settings fall back to safe defaults', () => {
  assert.deepEqual(normalizeLocalAppSettings(null), DEFAULT_LOCAL_APP_SETTINGS)
  assert.equal(normalizeLocalAppSettings({ device: { desktopNotifications: true } }).focus.enabled, false)
})
