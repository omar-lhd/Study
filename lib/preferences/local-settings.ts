export type NotificationTone = 'soft' | 'bell' | 'chime'
export type GroupAccessDefault = 'invited' | 'group'
export interface LocalAppSettings {
  sound: { enabled: boolean; tone: NotificationTone; volume: number }
  device: { label: string; desktopNotifications: boolean }
  focus: { enabled: boolean; durationMinutes: 25 | 50 | 90; silenceNotifications: boolean; endsAt: number | null }
  groups: { defaultAccess: GroupAccessDefault }
}
export const DEFAULT_LOCAL_APP_SETTINGS: LocalAppSettings = {
  sound: { enabled: true, tone: 'soft', volume: 45 },
  device: { label: '', desktopNotifications: false },
  focus: { enabled: false, durationMinutes: 25, silenceNotifications: true, endsAt: null },
  groups: { defaultAccess: 'invited' },
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
export function normalizeLocalAppSettings(value: unknown): LocalAppSettings {
  if (!isRecord(value)) return DEFAULT_LOCAL_APP_SETTINGS
  const sound = isRecord(value.sound) ? value.sound : {}
  const device = isRecord(value.device) ? value.device : {}
  const focus = isRecord(value.focus) ? value.focus : {}
  const groups = isRecord(value.groups) ? value.groups : {}
  const tone: NotificationTone = sound.tone === 'bell' || sound.tone === 'chime' ? sound.tone : 'soft'
  const duration = focus.durationMinutes === 50 || focus.durationMinutes === 90 ? focus.durationMinutes : 25
  return {
    sound: { enabled: sound.enabled !== false, tone, volume: typeof sound.volume === 'number' && Number.isFinite(sound.volume) ? Math.min(100, Math.max(0, sound.volume)) : 45 },
    device: { label: typeof device.label === 'string' ? device.label.slice(0, 40) : '', desktopNotifications: device.desktopNotifications === true },
    focus: { enabled: focus.enabled === true, durationMinutes: duration, silenceNotifications: focus.silenceNotifications !== false, endsAt: typeof focus.endsAt === 'number' && Number.isFinite(focus.endsAt) ? focus.endsAt : null },
    groups: { defaultAccess: groups.defaultAccess === 'group' ? 'group' : 'invited' },
  }
}
const STORAGE_KEY = 'nafas:app-settings:v1'
export function readLocalAppSettings(): LocalAppSettings {
  if (typeof window === 'undefined') return DEFAULT_LOCAL_APP_SETTINGS
  try { const raw = window.localStorage.getItem(STORAGE_KEY); return raw ? normalizeLocalAppSettings(JSON.parse(raw)) : DEFAULT_LOCAL_APP_SETTINGS }
  catch { return DEFAULT_LOCAL_APP_SETTINGS }
}
export function writeLocalAppSettings(value: LocalAppSettings): void {
  if (typeof window !== 'undefined') window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizeLocalAppSettings(value)))
}
export function isFocusModeActive(now = Date.now()): boolean {
  const focus = readLocalAppSettings().focus
  return focus.enabled && focus.silenceNotifications && (focus.endsAt === null || focus.endsAt > now)
}
export function shouldShowDesktopNotifications(): boolean {
  return readLocalAppSettings().device.desktopNotifications && !isFocusModeActive()
}
export function playNotificationTone(): void {
  if (typeof window === 'undefined') return
  const { enabled, tone, volume } = readLocalAppSettings().sound
  if (!enabled || volume <= 0 || !window.AudioContext) return
  try {
    const context = new window.AudioContext()
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    const frequencies = tone === 'bell' ? [880, 1174] : tone === 'chime' ? [660, 990] : [520]
    const now = context.currentTime
    oscillator.type = tone === 'soft' ? 'sine' : 'triangle'
    oscillator.frequency.setValueAtTime(frequencies[0] ?? 520, now)
    if (frequencies[1]) oscillator.frequency.setValueAtTime(frequencies[1], now + 0.12)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume / 100 * 0.12), now + 0.025)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32)
    oscillator.connect(gain); gain.connect(context.destination)
    oscillator.start(now); oscillator.stop(now + 0.34)
    oscillator.onended = () => { void context.close() }
  } catch { /* Audio can be unavailable until a user gesture. */ }
}
