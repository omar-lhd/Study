'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Check, CircleHelp, Clock3, Laptop, LoaderCircle, Pencil, RefreshCw, Smartphone, Tablet, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/field'
import { usePreferences } from '@/components/providers/preferences-provider'
import { cloudRest, getValidCloudSession } from '@/lib/chats/cloud-client'
import { detectDevice, getDeviceKey, registerOrHeartbeatDevice, type ConnectedDevice } from '@/lib/devices/connected-devices'

type DeviceStatus = 'online' | 'idle' | 'signed-out'

function relativeTime(value: string, ar: boolean): string {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000))
  if (seconds < 60) return ar ? 'الآن' : 'Now'
  const units: Array<[number, Intl.RelativeTimeFormatUnit]> = [
    [60 * 60 * 24 * 365, 'year'], [60 * 60 * 24 * 30, 'month'],
    [60 * 60 * 24 * 7, 'week'], [60 * 60 * 24, 'day'],
    [60 * 60, 'hour'], [60, 'minute'],
  ]
  const [size, unit] = units.find(([size]) => seconds >= size) ?? [60, 'minute']
  const amount = Math.floor(seconds / size)
  return new Intl.RelativeTimeFormat(ar ? 'ar' : 'en', { numeric: 'auto' }).format(-amount, unit)
}

function statusOf(device: ConnectedDevice): DeviceStatus {
  if (device.signed_out_at) return 'signed-out'
  return Date.now() - new Date(device.last_seen_at).getTime() < 90_000 ? 'online' : 'idle'
}

export function ConnectedDevicesPanel() {
  const { locale } = usePreferences()
  const ar = locale === 'ar'
  const [devices, setDevices] = useState<ConnectedDevice[]>([])
  const [currentKey, setCurrentKey] = useState('')
  const [currentName, setCurrentName] = useState('')
  const [editKey, setEditKey] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [clock, setClock] = useState(Date.now())

  const refresh = useCallback(async (showSpinner = false) => {
    if (showSpinner) setRefreshing(true)
    setError('')
    try {
      const session = await getValidCloudSession()
      const key = getDeviceKey()
      setCurrentKey(key)
      const query = 'nafas_devices?select=id,device_key,device_type,device_name,user_agent,last_seen_at,signed_out_at,created_at&user_id=eq.' +
        encodeURIComponent(session.user.id) + '&order=last_seen_at.desc'
      const existing = await cloudRest<ConnectedDevice[]>(query)
      const current = existing.find(device => device.device_key === key)
      const detected = detectDevice()
      const name = current?.device_name || detected.name
      setCurrentName(name)
      await registerOrHeartbeatDevice(name)
      const rows = await cloudRest<ConnectedDevice[]>(query)
      setDevices(rows.sort((a, b) => Number(b.device_key === key) - Number(a.device_key === key) || new Date(b.last_seen_at).getTime() - new Date(a.last_seen_at).getTime()))
    } catch {
      setError(ar ? 'تعذر تحميل الأجهزة الآن. تحقق من اتصالك ثم حدّث القائمة.' : 'Could not load devices. Check your connection and refresh.')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [ar])

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0)
    const poll = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh()
    }, 30_000)
    const onVisible = () => { if (document.visibilityState === 'visible') void refresh() }
    document.addEventListener('visibilitychange', onVisible)
    const tick = window.setInterval(() => setClock(Date.now()), 15_000)
    return () => {
      window.clearTimeout(timer)
      window.clearInterval(poll)
      window.clearInterval(tick)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refresh])

  async function saveName(device: ConnectedDevice) {
    const value = editName.trim().slice(0, 40)
    if (!value) return
    setSaving(true)
    setError('')
    try {
      const session = await getValidCloudSession()
      await cloudRest('nafas_devices?id=eq.' + encodeURIComponent(device.id) + '&user_id=eq.' + encodeURIComponent(session.user.id), {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ device_name: value, updated_at: new Date().toISOString() }),
      })
      setDevices(current => current.map(item => item.id === device.id ? { ...item, device_name: value } : item))
      if (device.device_key === currentKey) setCurrentName(value)
      setEditKey(null)
    } catch {
      setError(ar ? 'لم نتمكن من حفظ اسم الجهاز. حاول مرة أخرى.' : 'Could not save this device name. Please try again.')
    } finally { setSaving(false) }
  }

  const onlineCount = useMemo(() => devices.filter(device => statusOf(device) === 'online').length, [devices, clock])
  const statusLabel = (status: DeviceStatus) => status === 'online'
    ? (ar ? 'متصل الآن' : 'Online now')
    : status === 'idle' ? (ar ? 'غير نشط' : 'Inactive') : (ar ? 'تم تسجيل الخروج' : 'Signed out')
  const DeviceIcon = ({ type }: { type: ConnectedDevice['device_type'] }) => {
    const Icon = type === 'mobile' ? Smartphone : type === 'tablet' ? Tablet : Laptop
    return <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl border border-primary/15 bg-primary/10 text-primary"><Icon className="size-6" aria-hidden="true"/></span>
  }

  return <div className="space-y-4">
    <Card className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold">{ar ? 'الأجهزة المتصلة' : 'Connected devices'}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{ar ? 'الأجهزة التي سجلت الدخول إلى حساب Nafas، مع آخر نشاط لكل جهاز.' : 'Devices that have signed in to your Nafas account and their latest activity.'}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <details className="relative">
            <summary aria-label={ar ? 'شرح حالات الاتصال' : 'Connection status help'} title={ar ? 'شرح الحالات' : 'Status guide'} className="flex size-9 cursor-pointer list-none items-center justify-center rounded-full border border-border text-muted-foreground hover:bg-secondary"><CircleHelp className="size-4"/></summary>
            <div className="absolute end-0 top-11 z-20 w-64 rounded-xl border border-border bg-card p-3 text-xs shadow-xl">
              <p className="mb-2 font-semibold">{ar ? 'معاني حالات الجهاز' : 'Device status guide'}</p>
              <div className="space-y-2">
                <p className="flex items-start gap-2"><i className="mt-1 size-2 shrink-0 rounded-full bg-emerald-500"/><span>{ar ? 'أخضر: التطبيق مفتوح والجهاز يرسل تحديث اتصال.' : 'Green: the app is open and sending live heartbeats.'}</span></p>
                <p className="flex items-start gap-2"><i className="mt-1 size-2 shrink-0 rounded-full bg-amber-500"/><span>{ar ? 'برتقالي: لا يوجد تحديث حديث؛ قد يكون التطبيق مغلقًا أو في الخلفية.' : 'Orange: no recent heartbeat; the app may be closed or in the background.'}</span></p>
                <p className="flex items-start gap-2"><i className="mt-1 size-2 shrink-0 rounded-full bg-red-500"/><span>{ar ? 'أحمر: تم تسجيل الخروج من هذا الجهاز.' : 'Red: this device has been signed out.'}</span></p>
              </div>
            </div>
          </details>
          <Button type="button" variant="ghost" size="icon" aria-label={ar ? 'تحديث الأجهزة' : 'Refresh devices'} title={ar ? 'تحديث' : 'Refresh'} onClick={() => void refresh(true)} disabled={refreshing || loading}>
            {refreshing ? <LoaderCircle className="size-4 animate-spin"/> : <RefreshCw className="size-4"/>}
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1"><i className="size-2 rounded-full bg-emerald-500"/>{onlineCount} {ar ? 'متصل الآن' : 'online'}</span>
        <span>{devices.length} {ar ? 'جهاز مسجل' : 'registered devices'}</span>
      </div>
      {loading ? <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin"/>{ar ? 'جارٍ تحميل الأجهزة…' : 'Loading devices…'}</div> : devices.length === 0 ? <div className="rounded-2xl border border-dashed border-border px-4 py-8 text-center"><Smartphone className="mx-auto size-8 text-muted-foreground"/><p className="mt-3 font-medium">{ar ? 'لم يتم تسجيل أي أجهزة بعد' : 'No devices registered yet'}</p></div> : <div className="space-y-3">
        {devices.map(device => {
          const status = statusOf(device)
          const isCurrent = device.device_key === currentKey
          const dot = status === 'online' ? 'bg-emerald-500' : status === 'idle' ? 'bg-amber-500' : 'bg-red-500'
          const stamp = status === 'signed-out' ? device.signed_out_at || device.last_seen_at : device.last_seen_at
          return <div key={device.id} className="flex items-center gap-3 rounded-2xl border border-border bg-background/35 p-3 sm:p-4">
            <DeviceIcon type={device.device_type}/>
            <div className="min-w-0 flex-1">
              {editKey === device.id ? <div className="flex items-center gap-2">
                <Input autoFocus maxLength={40} value={editName} onChange={event => setEditName(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') void saveName(device); if (event.key === 'Escape') setEditKey(null) }} aria-label={ar ? 'اسم الجهاز' : 'Device name'} className="h-9 min-w-0"/>
                <Button type="button" size="icon" className="size-9 shrink-0" onClick={() => void saveName(device)} disabled={saving || !editName.trim()} aria-label={ar ? 'حفظ الاسم' : 'Save name'}><Check className="size-4"/></Button>
                <Button type="button" size="icon" variant="ghost" className="size-9 shrink-0" onClick={() => setEditKey(null)} aria-label={ar ? 'إلغاء' : 'Cancel'}><X className="size-4"/></Button>
              </div> : <div className="flex min-w-0 items-center gap-2">
                <p className="truncate text-sm font-semibold">{device.device_name}</p>
                <Button type="button" variant="ghost" size="icon" className="size-7 shrink-0 text-muted-foreground" aria-label={ar ? 'تعديل اسم الجهاز' : 'Edit device name'} title={ar ? 'تعديل الاسم' : 'Edit name'} onClick={() => { setEditKey(device.id); setEditName(device.device_name) }}><Pencil className="size-3.5"/></Button>
              </div>}
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5"><i className={'size-2 rounded-full ' + dot}/>{statusLabel(status)}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1"><Clock3 className="size-3"/>{relativeTime(stamp, ar)}</span>
                {isCurrent ? <span className="rounded-full bg-primary/10 px-2 py-0.5 text-primary">{ar ? 'هذا الجهاز' : 'This device'}</span> : null}
              </div>
            </div>
          </div>
        })}
      </div>}
      {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
      <p className="text-xs leading-5 text-muted-foreground">{ar ? 'يتم تحديث حالة الاتصال تلقائيًا أثناء فتح التطبيق. قد يتأخر تحديث الحالة قليلًا عند تعليق التطبيق في الخلفية.' : 'Connection status updates automatically while the app is open. Backgrounded apps may take a little longer to update.'}</p>
    </Card>
  </div>
}
