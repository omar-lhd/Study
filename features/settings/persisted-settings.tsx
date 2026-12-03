'use client'
import { useEffect, useState } from 'react'
import { Bell, BellOff, Check, Play } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input, Label, Select } from '@/components/ui/field'
import { usePreferences } from '@/components/providers/preferences-provider'
import { cloudRest, getValidCloudSession } from '@/lib/chats/cloud-client'
import { DEFAULT_LOCAL_APP_SETTINGS, isFocusModeActive, normalizeLocalAppSettings, playNotificationTone, readLocalAppSettings, writeLocalAppSettings, type LocalAppSettings } from '@/lib/preferences/local-settings'
type Panel = 'sound' | 'devices' | 'focus' | 'groups'
export function PersistedSettingsPanel({ panel }: { panel: Panel }) {
  const { locale } = usePreferences()
  const ar = locale === 'ar'
  const [settings, setSettings] = useState<LocalAppSettings>(DEFAULT_LOCAL_APP_SETTINGS)
  const [permission, setPermission] = useState<NotificationPermission>('default')
  const [saved, setSaved] = useState(false)
  const [clock, setClock] = useState(0)
  const [pushEnabled, setPushEnabled] = useState(false)
  const [pushSupported, setPushSupported] = useState(false)
  const [pushError, setPushError] = useState('')
  const [pushBusy, setPushBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    const timer = window.setTimeout(() => {
      const local = readLocalAppSettings()
      setSettings(local)
      if (typeof Notification !== 'undefined') setPermission(Notification.permission)
      void (async () => {
        try {
          const session = await getValidCloudSession()
          const rows = await cloudRest<Array<{ profile_metadata: Record<string, unknown> | null }>>(
            'profiles?select=profile_metadata&id=eq.' + encodeURIComponent(session.user.id) + '&limit=1',
          )
          const metadata = rows[0]?.profile_metadata ?? {}
          const accountSettings = metadata.nafas_settings && typeof metadata.nafas_settings === 'object'
            ? metadata.nafas_settings as Record<string, unknown>
            : {}
          if (!active) return
          const next = normalizeLocalAppSettings({
            ...local,
            sound: accountSettings.sound ?? local.sound,
            groups: accountSettings.groups ?? local.groups,
          })
          setSettings(next)
          writeLocalAppSettings(next)
        } catch {
          // Device-local settings remain usable when the account API is offline.
        }
      })()
    }, 0)
    return () => { active = false; window.clearTimeout(timer) }
  }, [])
  useEffect(() => {
    if (panel !== 'devices') return
    const supported = typeof navigator !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window
    const supportTimer = window.setTimeout(() => setPushSupported(supported), 0)
    if (!supported) return () => window.clearTimeout(supportTimer)
    let active = true
    void navigator.serviceWorker.getRegistration().then(registration => registration?.pushManager.getSubscription()).then(subscription => {
      if (active) setPushEnabled(Boolean(subscription))
    }).catch(() => {})
    return () => { active = false; window.clearTimeout(supportTimer) }
  }, [panel])
  useEffect(() => {
    if (panel !== 'focus') return
    const timer = window.setInterval(() => setClock(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [panel])
  function update<K extends keyof LocalAppSettings>(key: K, value: LocalAppSettings[K]) {
    const next = { ...settings, [key]: value }
    setSettings(next)
    writeLocalAppSettings(next)
    setSaved(false)
    setError('')
    if (key === 'sound' || key === 'groups') {
      void (async () => {
        try {
          const session = await getValidCloudSession()
          const rows = await cloudRest<Array<{ profile_metadata: Record<string, unknown> | null }>>(
            'profiles?select=profile_metadata&id=eq.' + encodeURIComponent(session.user.id) + '&limit=1',
          )
          const metadata = rows[0]?.profile_metadata ?? {}
          const accountSettings = metadata.nafas_settings && typeof metadata.nafas_settings === 'object'
            ? metadata.nafas_settings as Record<string, unknown>
            : {}
          await cloudRest('profiles?id=eq.' + encodeURIComponent(session.user.id), {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({ profile_metadata: { ...metadata, nafas_settings: { ...accountSettings, [key]: value } } }),
          })
          setSaved(true)
        } catch {
          setError(ar ? 'حُفظ الإعداد على الجهاز، لكن تعذرت مزامنته مع الحساب.' : 'Saved on this device, but account sync failed.')
        }
      })()
    } else {
      setSaved(true)
    }
  }
  function decodeVapidKey(value: string): Uint8Array {
    const padding = '='.repeat((4 - value.length % 4) % 4)
    const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/')
    const raw = window.atob(base64)
    return Uint8Array.from(raw, char => char.charCodeAt(0))
  }
  async function enablePushNotifications() {
    setPushBusy(true); setPushError('')
    try {
      const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
      if (!publicKey) throw new Error('PUSH_PUBLIC_KEY_MISSING')
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) throw new Error('PUSH_UNSUPPORTED')
      const result = await Notification.requestPermission()
      setPermission(result)
      if (result !== 'granted') throw new Error('PUSH_PERMISSION_DENIED')
      const registration = await navigator.serviceWorker.register('/sw.js')
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeVapidKey(publicKey) as BufferSource,
      })
      const json = subscription.toJSON()
      if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) throw new Error('PUSH_SUBSCRIPTION_INVALID')
      await cloudRest('push_subscriptions', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({ endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth, device_label: settings.device.label }),
      })
      setPushEnabled(true)
      update('device', { ...settings.device, desktopNotifications: true })
    } catch (cause) {
      const code = cause instanceof Error ? cause.message : ''
      setPushError(code === 'PUSH_PUBLIC_KEY_MISSING' ? (ar ? 'لم يضبط مسؤول المشروع مفتاح Web Push العام بعد.' : 'The project administrator has not configured the Web Push public key.') : code === 'PUSH_UNSUPPORTED' ? (ar ? 'هذا المتصفح لا يدعم إشعارات Push.' : 'This browser does not support Push notifications.') : code === 'PUSH_PERMISSION_DENIED' ? (ar ? 'يجب السماح بإشعارات المتصفح أولًا.' : 'Allow browser notifications to enable Push.') : (ar ? 'تعذر تفعيل إشعارات Push.' : 'Could not enable Push notifications.'))
    } finally { setPushBusy(false) }
  }
  async function disablePushNotifications() {
    setPushBusy(true); setPushError('')
    try {
      const registration = await navigator.serviceWorker.getRegistration()
      const subscription = await registration?.pushManager.getSubscription()
      if (subscription) {
        await cloudRest('push_subscriptions?endpoint=eq.' + encodeURIComponent(subscription.endpoint), { method: 'DELETE' })
        await subscription.unsubscribe()
      }
      setPushEnabled(false)
    } catch {
      setPushError(ar ? 'تعذر إيقاف إشعارات Push.' : 'Could not disable Push notifications.')
    } finally { setPushBusy(false) }
  }
  async function enableDesktopNotifications() {
    if (typeof Notification === 'undefined') return
    const result = await Notification.requestPermission()
    setPermission(result)
    update('device', { ...settings.device, desktopNotifications: result === 'granted' })
  }
  function toggleFocus(enabled: boolean) {
    update('focus', { ...settings.focus, enabled, endsAt: enabled ? Date.now() + settings.focus.durationMinutes * 60_000 : null })
    document.documentElement.dataset.focusMode = enabled ? 'true' : 'false'
  }
  const focusRemaining = settings.focus.endsAt ? Math.max(0, Math.ceil((settings.focus.endsAt - clock) / 60_000)) : 0
  return <Card className="space-y-4">
    {panel === 'sound' ? <>
      <div><h2 className="font-semibold">{ar ? 'أصوات التطبيق' : 'App sounds'}</h2><p className="mt-1 text-sm text-muted-foreground">{ar ? 'احفظ اختيارك لهذا المتصفح، وجرّب نغمة الإشعار قبل اعتمادها.' : 'Save your sound preference on this device and preview the notification tone.'}</p></div>
      <label className="flex items-center justify-between gap-3 rounded-xl border border-border p-3"><span className="text-sm font-medium">{ar ? 'تفعيل أصوات الإشعارات' : 'Notification sounds'}</span><input type="checkbox" checked={settings.sound.enabled} onChange={e => update('sound', { ...settings.sound, enabled: e.target.checked })} className="size-5 accent-primary"/></label>
      <div className="grid gap-2"><Label htmlFor="sound-tone">{ar ? 'نغمة الإشعار' : 'Notification tone'}</Label><Select id="sound-tone" value={settings.sound.tone} onChange={e => update('sound', { ...settings.sound, tone: e.target.value as LocalAppSettings['sound']['tone'] })}><option value="soft">{ar ? 'هادئة' : 'Soft'}</option><option value="bell">{ar ? 'جرس' : 'Bell'}</option><option value="chime">{ar ? 'رنين' : 'Chime'}</option></Select></div>
      <div className="grid gap-2"><Label htmlFor="sound-volume">{ar ? 'مستوى الصوت' : 'Volume'} · {settings.sound.volume}%</Label><input id="sound-volume" type="range" min="0" max="100" value={settings.sound.volume} onChange={e => update('sound', { ...settings.sound, volume: Number(e.target.value) })} className="w-full accent-primary"/></div>
      <Button type="button" variant="outline" onClick={playNotificationTone} disabled={!settings.sound.enabled || settings.sound.volume === 0}><Play className="size-4"/>{ar ? 'تشغيل عينة' : 'Play sample'}</Button>
    </> : null}
    {panel === 'devices' ? <>
      <div><h2 className="font-semibold">{ar ? 'هذا الجهاز والمتصفح' : 'This device and browser'}</h2><p className="mt-1 text-sm text-muted-foreground">{ar ? 'إعدادات الجهاز محلية ولا تمنح أجهزة أخرى صلاحية الوصول إلى حسابك.' : 'Device controls are stored locally and do not grant another device access to your account.'}</p></div>
      <div className="grid gap-2"><Label htmlFor="device-label">{ar ? 'اسم الجهاز' : 'Device name'}</Label><Input id="device-label" maxLength={40} value={settings.device.label} placeholder={ar ? 'مثال: هاتفي' : 'e.g. My phone'} onChange={e => update('device', { ...settings.device, label: e.target.value })}/></div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3"><div className="flex items-center gap-2 text-sm">{permission === 'granted' ? <Bell className="size-4 text-primary"/> : <BellOff className="size-4 text-muted-foreground"/>}<span>{permission === 'granted' ? (ar ? 'إذن إشعارات المتصفح مفعّل' : 'Browser permission granted') : permission === 'denied' ? (ar ? 'الإذن محظور من المتصفح' : 'Blocked by browser') : (ar ? 'إشعارات المتصفح غير مفعّلة' : 'Browser notifications not enabled')}</span></div><Button size="sm" variant="outline" onClick={() => void enableDesktopNotifications()} disabled={permission === 'denied'}>{ar ? 'تفعيل' : 'Enable'}</Button></div>
      <label className="flex items-center justify-between gap-3 rounded-xl border border-border p-3"><span className="text-sm font-medium">{ar ? 'عرض الإشعارات على هذا الجهاز' : 'Show notifications on this device'}</span><input type="checkbox" checked={settings.device.desktopNotifications} onChange={e => update('device', { ...settings.device, desktopNotifications: e.target.checked && permission === 'granted' })} className="size-5 accent-primary"/></label>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3"><div><p className="text-sm font-medium">{ar ? 'إشعارات Push في الخلفية' : 'Background Push notifications'}</p><p className="mt-1 text-xs text-muted-foreground">{ar ? 'تعمل عندما يكون المتصفح مغلقًا أو التطبيق في الخلفية بعد إعداد مفاتيح الخادم.' : 'Works while the app is in the background once server VAPID keys and dispatch secrets are configured.'}</p></div><Button type="button" size="sm" variant="outline" disabled={pushBusy || !pushSupported} onClick={() => void (pushEnabled ? disablePushNotifications() : enablePushNotifications())}>{pushBusy ? (ar ? 'جارٍ التنفيذ…' : 'Working…') : pushEnabled ? (ar ? 'إيقاف Push' : 'Disable Push') : (ar ? 'تفعيل Push' : 'Enable Push')}</Button></div>
      {pushError ? <p role="alert" className="text-xs text-danger">{pushError}</p> : null}
    </> : null}
    {panel === 'focus' ? <>
      <div><h2 className="font-semibold">{ar ? 'وضع التركيز' : 'Focus mode'}</h2><p className="mt-1 text-sm text-muted-foreground">{ar ? 'يوقف إشعارات الجهاز وأصوات التنبيه مؤقتًا دون تغيير حالة الجلسة أو حذف التنبيهات.' : 'Temporarily suppresses device notifications and alert sounds without changing study sessions or deleting notifications.'}</p></div>
      <label className="flex items-center justify-between gap-3 rounded-xl border border-border p-3"><span className="text-sm font-medium">{ar ? 'تشغيل وضع التركيز' : 'Enable focus mode'}</span><input type="checkbox" checked={settings.focus.enabled && (settings.focus.endsAt === null || settings.focus.endsAt > clock)} onChange={e => toggleFocus(e.target.checked)} className="size-5 accent-primary"/></label>
      <div className="grid gap-2"><Label htmlFor="focus-duration">{ar ? 'مدة التركيز' : 'Focus duration'}</Label><Select id="focus-duration" value={String(settings.focus.durationMinutes)} onChange={e => update('focus', { ...settings.focus, durationMinutes: Number(e.target.value) as 25 | 50 | 90 })}><option value="25">25 {ar ? 'دقيقة' : 'minutes'}</option><option value="50">50 {ar ? 'دقيقة' : 'minutes'}</option><option value="90">90 {ar ? 'دقيقة' : 'minutes'}</option></Select></div>
      <label className="flex items-center justify-between gap-3 rounded-xl border border-border p-3"><span className="text-sm font-medium">{ar ? 'كتم إشعارات الجهاز أثناء التركيز' : 'Silence device notifications while focusing'}</span><input type="checkbox" checked={settings.focus.silenceNotifications} onChange={e => update('focus', { ...settings.focus, silenceNotifications: e.target.checked })} className="size-5 accent-primary"/></label>
      {settings.focus.enabled ? <p role="status" className="text-sm text-primary">{isFocusModeActive(clock) ? (ar ? 'متبقي ' + focusRemaining + ' دقيقة' : focusRemaining + ' minutes remaining') : (ar ? 'انتهت مدة التركيز. أوقف الوضع أو ابدأ جلسة جديدة.' : 'Focus time ended. Turn it off or start another focus period.')}</p> : null}
      <Button type="button" variant="outline" onClick={() => toggleFocus(false)} disabled={!settings.focus.enabled}>{ar ? 'إنهاء وضع التركيز' : 'End focus mode'}</Button>
    </> : null}
    {panel === 'groups' ? <>
      <div><h2 className="font-semibold">{ar ? 'تفضيلات جلسات المجموعة' : 'Group session preferences'}</h2><p className="mt-1 text-sm text-muted-foreground">{ar ? 'يُستخدم الخيار الافتراضي عند فتح نموذج إنشاء جلسة جماعية، ويمكن تغييره قبل الإنشاء.' : 'This default is preselected in the group-session creation form and can be changed before creating a session.'}</p></div>
      <div className="grid gap-2"><Label htmlFor="group-access-default">{ar ? 'الوصول الافتراضي للجلسة' : 'Default session access'}</Label><Select id="group-access-default" value={settings.groups.defaultAccess} onChange={e => update('groups', { defaultAccess: e.target.value as LocalAppSettings['groups']['defaultAccess'] })}><option value="invited">{ar ? 'المدعوون فقط' : 'Invited members only'}</option><option value="group">{ar ? 'أعضاء المجتمع المعتمدون' : 'Approved community members'}</option></Select></div>
      <p className="text-xs text-muted-foreground">{ar ? 'تظل صلاحيات الميكروفون محكومة بمقاعد المتحدث وموافقة الجلسة، ولا يتم فتح الميكروفون تلقائيًا.' : 'Microphone access remains governed by speaker seats and session approval; the app never auto-publishes your microphone.'}</p>
    </> : null}
    {error ? <p role="alert" className="text-xs text-danger">{error}</p> : null}
    {saved ? <p role="status" className="flex items-center gap-2 text-xs text-emerald-600"><Check className="size-3"/>{ar ? 'تم حفظ الإعداد على هذا الجهاز.' : 'Setting saved on this device.'}</p> : null}
  </Card>
}
