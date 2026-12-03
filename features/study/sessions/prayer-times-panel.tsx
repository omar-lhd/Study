'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { BellRing, MapPin, Save } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input, Label, Select } from '@/components/ui/field'
import { usePreferences } from '@/components/providers/preferences-provider'
import { syncSharedSessionPrayerSchedule } from './use-sessions'

type Coordinates = { latitude: number; longitude: number }
type PrayerSettings = { city: string; country: string; method: number; school: number; coordinates: Coordinates | null; autoPausePersonal: boolean; autoPauseShared: boolean }
type PrayerName = 'Fajr' | 'Dhuhr' | 'Asr' | 'Maghrib' | 'Isha'
type PrayerEntry = { name: PrayerName; at: number; dateKey: string }
type ApiPayload = {
  code: number
  data?: {
    timings?: Record<string, string>
    meta?: { timezone?: string }
    date?: { hijri?: { date?: string; month?: { en?: string; ar?: string }; year?: string } }
  }
}

const STORAGE_KEY = 'psc:prayer-settings:v1'
const DEFAULTS: PrayerSettings = { city: 'Cairo', country: 'Egypt', method: 5, school: 0, coordinates: null, autoPausePersonal: false, autoPauseShared: false }
const PRAYERS: PrayerName[] = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha']

function partsInZone(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date)
  const get = (type: string) => parts.find(part => part.type === type)?.value ?? '01'
  return { year: Number(get('year')), month: Number(get('month')), day: Number(get('day')) }
}

function dateKeyInZone(date: Date, timeZone: string) {
  const { year, month, day } = partsInZone(date, timeZone)
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function shiftDate(key: string, offset: number) {
  const [year = 1970, month = 1, day = 1] = key.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day + offset, 12))
  return date.toISOString().slice(0, 10)
}

function apiDate(key: string) {
  const [year = '1970', month = '01', day = '01'] = key.split('-')
  return `${day}-${month}-${year}`
}

function offsetAt(instant: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(instant))
  const get = (type: string) => Number(parts.find(part => part.type === type)?.value ?? 0)
  return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')) - instant
}

function zonedTimeToUtc(dateKey: string, time: string, timeZone: string) {
  const [year = 1970, month = 1, day = 1] = dateKey.split('-').map(Number)
  const [hour = 0, minute = 0] = time.slice(0, 5).split(':').map(Number)
  const wallClockUtc = Date.UTC(year, month - 1, day, hour, minute)
  let instant = wallClockUtc
  for (let attempt = 0; attempt < 2; attempt += 1) instant = wallClockUtc - offsetAt(instant, timeZone)
  return instant
}

function cleanTime(value: string | undefined) {
  return (value ?? '').replace(/\s*\([^)]*\)/g, '').trim().slice(0, 5)
}

function formatPrayerName(name: PrayerName, ar: boolean) {
  return ar ? ({ Fajr: 'الفجر', Dhuhr: 'الظهر', Asr: 'العصر', Maghrib: 'المغرب', Isha: 'العشاء' }[name]) : name
}

function countdown(milliseconds: number, ar: boolean) {
  const total = Math.max(0, Math.floor(milliseconds / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  return ar ? `${hours}س ${minutes}د ${seconds}ث` : `${hours}h ${minutes}m ${seconds}s`
}

export function PrayerTimesPanel({ onPrayerReached, allowAutoPause = true, sharedSession = false, sessionId }: { onPrayerReached?: (prayer: PrayerName) => void; allowAutoPause?: boolean; sharedSession?: boolean; sessionId?: string }) {
  const { locale } = usePreferences()
  const ar = locale === 'ar'
  const [settings, setSettings] = useState<PrayerSettings>(DEFAULTS)
  const [draftCity, setDraftCity] = useState(DEFAULTS.city)
  const [draftCountry, setDraftCountry] = useState(DEFAULTS.country)
  const [draftMethod, setDraftMethod] = useState(String(DEFAULTS.method))
  const [schedule, setSchedule] = useState<PrayerEntry[]>([])
  const [timezone, setTimezone] = useState('Africa/Cairo')
  const [hijri, setHijri] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const triggeredRef = useRef(new Set<string>())
  const syncedScheduleRef = useRef('')
  const [scheduleSyncError, setScheduleSyncError] = useState('')

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY)
        if (raw) {
          const saved = JSON.parse(raw) as Partial<PrayerSettings> & { autoPause?: boolean }
          const next = { ...DEFAULTS, ...saved, autoPausePersonal: saved.autoPausePersonal ?? saved.autoPause ?? false, autoPauseShared: saved.autoPauseShared ?? false }
          setSettings(next)
          setDraftCity(next.city)
          setDraftCountry(next.country)
          setDraftMethod(String(next.method))
        }
      } catch { /* Use safe defaults when local preferences are unavailable. */ }
    }, 0)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    let alive = true
    async function load() {
      setLoading(true)
      setError('')
      try {
        const dateKey = dateKeyInZone(new Date(), timezone)
        const fetchDate = async (key: string): Promise<ApiPayload> => {
          const base = settings.coordinates
            ? `https://api.aladhan.com/v1/timings/${apiDate(key)}?latitude=${settings.coordinates.latitude}&longitude=${settings.coordinates.longitude}`
            : `https://api.aladhan.com/v1/timingsByCity/${apiDate(key)}?city=${encodeURIComponent(settings.city)}&country=${encodeURIComponent(settings.country)}`
          const response = await fetch(`${base}&method=${settings.method}&school=${settings.school}`, { cache: 'no-store' })
          if (!response.ok) throw new Error('PRAYER_API_UNAVAILABLE')
          const payload = await response.json() as ApiPayload
          if (payload.code !== 200 || !payload.data?.timings) throw new Error('PRAYER_TIMINGS_UNAVAILABLE')
          return payload
        }
        let today = await fetchDate(dateKey)
        const nextTimezone = today.data?.meta?.timezone || timezone
        const actualDateKey = dateKeyInZone(new Date(), nextTimezone)
        if (actualDateKey !== dateKey) today = await fetchDate(actualDateKey)
        const tomorrowKey = shiftDate(actualDateKey, 1)
        const tomorrow = await fetchDate(tomorrowKey)
        const entries: PrayerEntry[] = []
        for (const name of PRAYERS) {
          const time = cleanTime(today.data?.timings?.[name])
          if (time) entries.push({ name, at: zonedTimeToUtc(actualDateKey, time, nextTimezone), dateKey: actualDateKey })
        }
        for (const name of PRAYERS) {
          const time = cleanTime(tomorrow.data?.timings?.[name])
          if (time) entries.push({ name, at: zonedTimeToUtc(tomorrowKey, time, nextTimezone), dateKey: tomorrowKey })
        }
        if (!alive) return
        setTimezone(nextTimezone)
        setHijri(today.data?.date?.hijri?.date ? `${today.data.date.hijri.date} · ${ar ? today.data.date.hijri.month?.ar ?? '' : today.data.date.hijri.month?.en ?? ''} ${today.data.date.hijri.year ?? ''}` : '')
        setSchedule(entries.sort((a, b) => a.at - b.at))
      } catch {
        if (alive) setError(ar ? 'تعذر تحميل مواقيت الصلاة. راجع المدينة أو الاتصال.' : 'Could not load prayer times. Check the city or connection.')
      } finally {
        if (alive) setLoading(false)
      }
    }
    const initial = window.setTimeout(() => void load(), 0)
    const refresh = window.setInterval(() => void load(), 6 * 60 * 60 * 1000)
    return () => { alive = false; window.clearTimeout(initial); window.clearInterval(refresh) }
  }, [settings, timezone, ar])

  useEffect(() => {
    if (sharedSession || !allowAutoPause || !settings.autoPausePersonal || !onPrayerReached) return
    for (const prayer of schedule) {
      const key = `${prayer.dateKey}:${prayer.name}`
      if (prayer.at <= now && prayer.at > now - 90_000 && !triggeredRef.current.has(key)) {
        triggeredRef.current.add(key)
        onPrayerReached(prayer.name)
      }
    }
  }, [allowAutoPause, now, onPrayerReached, schedule, settings.autoPausePersonal, sharedSession])

  useEffect(() => {
    if (!sharedSession || !sessionId || !allowAutoPause || !settings.autoPauseShared || loading || error) return
    const nowAtSync = Date.now()
    const entries = schedule.filter(prayer => prayer.at > nowAtSync && prayer.at <= nowAtSync + 48 * 60 * 60 * 1000)
    if (!entries.length) return
    const signature = sessionId + ':' + timezone + ':' + JSON.stringify(entries.map(entry => [entry.name, entry.at]))
    if (signature === syncedScheduleRef.current) return
    syncedScheduleRef.current = signature
    void syncSharedSessionPrayerSchedule(sessionId, timezone, entries)
      .then(() => setScheduleSyncError(''))
      .catch(() => {
        syncedScheduleRef.current = ''
        setScheduleSyncError(ar
          ? 'تعذر حفظ مواقيت الصلاة على الخادم؛ لن يعمل الإيقاف المشترك عند انقطاع المضيف.'
          : 'Could not save prayer times on the server; shared auto-pause will not survive a host disconnect.')
      })
  }, [allowAutoPause, ar, error, loading, schedule, sessionId, settings.autoPauseShared, sharedSession, timezone])

  const nextPrayer = useMemo(() => schedule.find(prayer => prayer.at > now) ?? null, [schedule, now])
  const todayKey = dateKeyInZone(new Date(now), timezone)
  const todaySchedule = schedule.filter(prayer => prayer.dateKey === todayKey)

  function saveSettings(next: PrayerSettings) {
    setSettings(next)
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next)) } catch { /* Settings remain in memory for this visit. */ }
  }

  async function saveLocation() {
    setSaving(true)
    try {
      const method = Number(draftMethod)
      if (!draftCity.trim() && !settings.coordinates) throw new Error('CITY_REQUIRED')
      const next = { ...settings, city: draftCity.trim() || settings.city, country: draftCountry.trim() || settings.country, method }
      saveSettings(next)
      toast.success(ar ? 'تم حفظ إعدادات مواقيت الصلاة.' : 'Prayer settings saved.')
    } catch {
      toast.error(ar ? 'أدخل المدينة والدولة.' : 'Enter a city and country.')
    } finally { setSaving(false) }
  }

  function useDeviceLocation() {
    if (!navigator.geolocation) {
      toast.error(ar ? 'الموقع غير مدعوم على هذا الجهاز.' : 'Location is not supported on this device.')
      return
    }
    navigator.geolocation.getCurrentPosition(position => {
      saveSettings({ ...settings, coordinates: { latitude: position.coords.latitude, longitude: position.coords.longitude } })
      toast.success(ar ? 'تم استخدام موقع الجهاز لمواقيت الصلاة.' : 'Device location saved for prayer times.')
    }, () => toast.error(ar ? 'لم نتمكن من الوصول للموقع. يمكنك إدخال المدينة يدويًا.' : 'Location was not available. You can enter a city manually.'), { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60 * 60 * 1000 })
  }

  function clearDeviceLocation() {
    saveSettings({ ...settings, city: draftCity.trim() || settings.city, country: draftCountry.trim() || settings.country, coordinates: null })
  }

  return <Card className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2"><BellRing className="size-4 text-primary" /><h3 className="font-semibold">{ar ? 'مواقيت الصلاة' : 'Prayer times'}</h3></div>
      {hijri ? <span className="text-xs text-muted-foreground">{hijri}</span> : null}
    </div>
    {loading ? <p className="text-sm text-muted-foreground">{ar ? 'جاري تحميل المواقيت…' : 'Loading prayer times…'}</p> : error ? <p role="status" className="text-sm text-muted-foreground">{error}</p> : <>
      <div className="grid grid-cols-5 gap-1.5">
        {todaySchedule.map(prayer => <div key={prayer.name} className={`rounded-lg p-2 text-center ${nextPrayer?.name === prayer.name && nextPrayer.dateKey === todayKey ? 'bg-primary/10 text-primary' : 'bg-secondary/60'}`}><p className="text-[11px] text-muted-foreground">{formatPrayerName(prayer.name, ar)}</p><p className="mt-1 text-sm font-semibold tabular-nums" dir="ltr">{new Intl.DateTimeFormat(ar ? 'ar-EG' : 'en-US', { hour: '2-digit', minute: '2-digit', timeZone: timezone }).format(prayer.at)}</p></div>)}
      </div>
      {nextPrayer ? <div className="flex items-center justify-between rounded-lg bg-secondary/50 px-3 py-2"><span className="text-sm">{ar ? 'الصلاة القادمة' : 'Next prayer'}: <strong>{formatPrayerName(nextPrayer.name, ar)}</strong></span><span className="font-mono text-sm tabular-nums" dir="ltr">{countdown(nextPrayer.at - now, ar)}</span></div> : null}
    </>}
    <details className="rounded-lg border border-border p-3">
      <summary className="cursor-pointer text-sm font-medium">{ar ? 'إعدادات المدينة والتنبيه' : 'Location and pause settings'}</summary>
      <div className="mt-3 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div><Label htmlFor="prayer-city">{ar ? 'المدينة' : 'City'}</Label><Input id="prayer-city" value={draftCity} onChange={event => setDraftCity(event.target.value)} /></div>
          <div><Label htmlFor="prayer-country">{ar ? 'الدولة' : 'Country'}</Label><Input id="prayer-country" value={draftCountry} onChange={event => setDraftCountry(event.target.value)} /></div>
        </div>
        <div><Label htmlFor="prayer-method">{ar ? 'طريقة الحساب' : 'Calculation method'}</Label><Select id="prayer-method" value={draftMethod} onChange={event => setDraftMethod(event.target.value)}><option value="5">{ar ? 'الهيئة المصرية العامة للمساحة' : 'Egyptian General Authority of Survey'}</option><option value="4">{ar ? 'أم القرى' : 'Umm Al-Qura'}</option><option value="3">{ar ? 'رابطة العالم الإسلامي' : 'Muslim World League'}</option><option value="2">{ar ? 'الجمعية الإسلامية لأمريكا الشمالية' : 'ISNA'}</option></Select></div>
        {settings.coordinates ? <p className="text-xs text-primary">{ar ? 'يتم استخدام موقع الجهاز المحفوظ.' : 'Saved device coordinates are currently in use.'}</p> : null}
        <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={useDeviceLocation}><MapPin />{ar ? 'استخدم موقعي' : 'Use my location'}</Button>{settings.coordinates ? <Button size="sm" variant="ghost" onClick={clearDeviceLocation}>{ar ? 'استخدم المدينة المكتوبة' : 'Use manual city'}</Button> : null}<Button size="sm" onClick={() => void saveLocation()} disabled={saving}><Save />{ar ? 'حفظ' : 'Save'}</Button></div>
        {allowAutoPause ? <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={sharedSession ? settings.autoPauseShared : settings.autoPausePersonal} onChange={event => {
          const enabled = event.target.checked
          saveSettings({ ...settings, [sharedSession ? 'autoPauseShared' : 'autoPausePersonal']: enabled })
          if (sharedSession && sessionId && !enabled) {
            syncedScheduleRef.current = ''
            void syncSharedSessionPrayerSchedule(sessionId, timezone, []).then(() => setScheduleSyncError('')).catch(() => setScheduleSyncError(ar ? 'تعذر تحديث جدول الصلاة على الخادم.' : 'Could not update the server prayer schedule.'))
          }
        }} />{ar ? 'إيقاف الجلسة تلقائيًا عند دخول وقت الصلاة' : 'Automatically pause the session at prayer time'}</label> : null}
        {scheduleSyncError ? <p role="alert" className="text-xs text-danger">{scheduleSyncError}</p> : null}
        <p className="text-xs text-muted-foreground">{ar ? (sharedSession ? 'يرسل المضيف مواقيت الـ48 ساعة القادمة إلى الخادم. ينفّذ الخادم الإيقاف للجميع حتى إذا انقطع اتصال المضيف. افتح اللوحة دوريًا لتحديث الجدول؛ وقد تختلف الحسابات دقائق عن توقيت المسجد المحلي.' : 'يعمل الإيقاف التلقائي الشخصي على هذا الجهاز ما دامت الجلسة مفتوحة. قد تختلف الحسابات دقائق عن توقيت المسجد المحلي.') : (sharedSession ? 'The host publishes the next 48 hours of prayer times to the server. The server pauses the shared timer for everyone even if the host disconnects. Reopen this panel periodically to refresh the schedule; calculated times may differ slightly from your local mosque.' : 'Personal auto-pause runs on this device while the session stays open. Calculated times may differ slightly from your local mosque.')}</p>
      </div>
    </details>
  </Card>
}
