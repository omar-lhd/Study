'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { ArrowUpRight, LoaderCircle } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { usePreferences } from '@/components/providers/preferences-provider'
import { cloudRest, getValidCloudSession } from '@/lib/chats/cloud-client'

type StoryAudience = 'community' | 'selected-members'
type ProfileMetadata = Record<string, unknown>

export function AccountSettings() {
  const { locale } = usePreferences()
  const ar = locale === 'ar'
  return <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
    <div><h2 className="font-semibold">{ar ? 'بيانات الحساب والملف الشخصي' : 'Account and profile'}</h2><p className="mt-1 text-sm text-muted-foreground">{ar ? 'عدّل اسمك واسم المستخدم والنبذة الظاهرة لأعضاء المجتمع.' : 'Update the name, username and bio shown to community members.'}</p></div>
    <Link href="/profile" className={buttonVariants({variant:'outline'})}>{ar ? 'إدارة الملف الشخصي' : 'Manage profile'} <ArrowUpRight className="size-4"/></Link>
  </Card>
}

export function NotificationSettings() {
  const { locale } = usePreferences()
  const ar = locale === 'ar'
  return <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
    <div><h2 className="font-semibold">{ar ? 'صندوق الإشعارات' : 'Notification inbox'}</h2><p className="mt-1 text-sm text-muted-foreground">{ar ? 'راجع الإشعارات المحفوظة، وحدد المقروء منها، واضبط تفضيلات تنبيهات الجلسات.' : 'Review persisted notifications, mark them read and manage study-session alert preferences.'}</p></div>
    <Link href="/notifications" className={buttonVariants({variant:'outline'})}>{ar ? 'فتح الإشعارات' : 'Open notifications'} <ArrowUpRight className="size-4"/></Link>
  </Card>
}

export function PrivacySettings() {
  const { locale } = usePreferences()
  const ar = locale === 'ar'
  const [audience,setAudience] = useState<StoryAudience>('community')
  const [metadata,setMetadata] = useState<ProfileMetadata>({})
  const [loading,setLoading] = useState(true)
  const [saving,setSaving] = useState(false)
  const [error,setError] = useState('')
  const [saved,setSaved] = useState(false)

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const session = await getValidCloudSession()
      const rows = await cloudRest<Array<{profile_metadata:ProfileMetadata|null}>>(
        'profiles?select=profile_metadata&id=eq.'+encodeURIComponent(session.user.id)+'&limit=1'
      )
      const value = rows[0]?.profile_metadata ?? {}
      setMetadata(value)
      setAudience(value.default_story_audience === 'selected-members' ? 'selected-members' : 'community')
    } catch {
      setError(ar ? 'تعذر تحميل إعداد الخصوصية. تحقق من الاتصال وحاول مرة أخرى.' : 'Could not load your privacy setting. Check your connection and retry.')
    } finally { setLoading(false) }
  },[ar])

  useEffect(() => { const timer=window.setTimeout(()=>void load(),0); return ()=>window.clearTimeout(timer) },[load])

  async function save() {
    setSaving(true); setError(''); setSaved(false)
    try {
      const session = await getValidCloudSession()
      const next = {...metadata,default_story_audience:audience}
      await cloudRest('profiles?id=eq.'+encodeURIComponent(session.user.id),{
        method:'PATCH',
        headers:{Prefer:'return=minimal'},
        body:JSON.stringify({profile_metadata:next})
      })
      setMetadata(next); setSaved(true)
    } catch {
      setError(ar ? 'لم يتم حفظ التغيير. حاول مرة أخرى.' : 'Your change was not saved. Please retry.')
    } finally { setSaving(false) }
  }

  return <Card className="space-y-4">
    <div><h2 className="font-semibold">{ar ? 'الجمهور الافتراضي للقصص' : 'Default Story audience'}</h2><p className="mt-1 text-sm text-muted-foreground">{ar ? 'يُستخدم هذا الاختيار تلقائيًا عند إنشاء قصة جديدة. يمكنك تغييره لكل قصة قبل النشر.' : 'This audience is preselected when you create a Story. You can still change it for each Story before publishing.'}</p></div>
    {loading ? <div className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin"/>{ar ? 'جاري تحميل إعداداتك…' : 'Loading your setting…'}</div> : <fieldset className="grid gap-3" disabled={saving}>
      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-3"><input className="mt-1" type="radio" name="story-audience" checked={audience==='community'} onChange={()=>{setAudience('community');setSaved(false)}}/><span><span className="block text-sm font-medium">{ar ? 'أعضاء المجتمع المعتمدون' : 'Approved community members'}</span><span className="mt-1 block text-xs text-muted-foreground">{ar ? 'يمكن لأعضاء مجتمعك المعتمدين رؤية القصة.' : 'Approved members of your community can see the Story.'}</span></span></label>
      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-3"><input className="mt-1" type="radio" name="story-audience" checked={audience==='selected-members'} onChange={()=>{setAudience('selected-members');setSaved(false)}}/><span><span className="block text-sm font-medium">{ar ? 'أعضاء تختارهم لكل قصة' : 'Members selected per Story'}</span><span className="mt-1 block text-xs text-muted-foreground">{ar ? 'لن تُنشر القصة قبل اختيار عضو واحد على الأقل.' : 'A Story cannot be published until you select at least one member.'}</span></span></label>
    </fieldset>}
    {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
    {saved ? <p role="status" className="text-sm text-emerald-600">{ar ? 'تم حفظ إعداد الخصوصية على حسابك.' : 'Your privacy preference was saved to your account.'}</p> : null}
    <div className="flex flex-wrap gap-2"><Button type="button" onClick={()=>void save()} disabled={loading||saving}>{saving ? <LoaderCircle className="size-4 animate-spin"/> : null}{ar ? 'حفظ الإعداد' : 'Save preference'}</Button><Button type="button" variant="ghost" onClick={()=>void load()} disabled={loading||saving}>{ar ? 'إعادة تحميل' : 'Reload'}</Button></div>
  </Card>
}
