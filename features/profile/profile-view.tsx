'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/headers'
import { Input, Label, Textarea } from '@/components/ui/field'
import { SectionLinks } from '@/components/shared/section-links'
import { PROFILE_SECTIONS } from '@/config/sections'
import { usePreferences } from '@/components/providers/preferences-provider'
import { cloudRest, getValidCloudSession } from '@/lib/chats/cloud-client'

type Profile = { id: string; display_name: string; username: string | null; bio: string | null }

export function ProfileView() {
  const { locale } = usePreferences()
  const ar = locale === 'ar'
  const [email, setEmail] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [username, setUsername] = useState('')
  const [bio, setBio] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    let active = true
    const load = async () => {
      try {
        const session = await getValidCloudSession()
        const rows = await cloudRest<Profile[]>(
          `profiles?select=id,display_name,username,bio&id=eq.${encodeURIComponent(session.user.id)}&limit=1`
        )
        if (!active) return
        setEmail(session.user.email ?? '')
        const profile = rows[0]
        if (profile) {
          setDisplayName(profile.display_name ?? '')
          setUsername(profile.username ?? '')
          setBio(profile.bio ?? '')
        }
      } catch {
        if (active) setError(ar ? 'تعذر تحميل بيانات الملف الشخصي. تحقق من اتصالك ثم حاول مجددًا.' : 'Could not load your profile. Check your connection and try again.')
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [ar])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const cleanName = displayName.trim()
    const cleanUsername = username.trim().replace(/^@/, '').toLowerCase()
    const cleanBio = bio.trim()
    if (cleanName.length < 2 || cleanName.length > 60 || !/^[a-zA-Z0-9_]{3,24}$/.test(cleanUsername) || cleanBio.length > 160) {
      setError(ar
        ? 'راجع البيانات: الاسم من حرفين إلى 60 حرفًا، واسم المستخدم من 3 إلى 24 حرفًا إنجليزيًا أو رقمًا أو _، والنبذة حتى 160 حرفًا.'
        : 'Check your details: name must be 2–60 characters, username 3–24 letters/numbers/underscores, and bio up to 160 characters.')
      setSuccess('')
      return
    }
    setSaving(true)
    setError('')
    setSuccess('')
    try {
      const session = await getValidCloudSession()
      await cloudRest<Profile[]>('profiles?on_conflict=id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify({
          id: session.user.id,
          display_name: cleanName,
          username: cleanUsername,
          bio: cleanBio || null,
        }),
      })
      setDisplayName(cleanName)
      setUsername(cleanUsername)
      setBio(cleanBio)
      setSuccess(ar ? 'تم حفظ تعديلات الملف الشخصي.' : 'Your profile changes have been saved.')
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : ''
      setError(/unique|duplicate/i.test(message)
        ? (ar ? 'اسم المستخدم ده مستخدم بالفعل. اختار اسمًا تانيًا.' : 'That username is already taken. Choose another.')
        : (ar ? 'تعذر حفظ التعديلات. حاول مرة تانية.' : 'Could not save your changes. Please try again.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title={ar ? 'ملفي الشخصي' : 'My profile'}
        description={ar ? 'حدّث الاسم واسم المستخدم والنبذة التي تظهر لأعضاء المجتمع.' : 'Manage the name, username and bio shown to your community.'}
      />
      <Card variant="panel" className="space-y-5">
        <div className="flex items-center gap-3">
          <Avatar name={displayName || (ar ? 'عضو' : 'Member')} size="lg" />
          <div className="min-w-0">
            <p className="truncate text-lg font-semibold">{displayName || (ar ? 'ملفك الشخصي' : 'Your profile')}</p>
            <p className="truncate text-sm text-muted-foreground" dir="ltr">{username ? '@' + username : email}</p>
          </div>
        </div>
        {loading ? <p className="text-sm text-muted-foreground">{ar ? 'جاري تحميل بياناتك…' : 'Loading your profile…'}</p> : (
          <form className="grid gap-4" onSubmit={save}>
            <div className="grid gap-1.5">
              <Label htmlFor="profile-email">{ar ? 'البريد الإلكتروني' : 'Email address'}</Label>
              <Input id="profile-email" value={email} readOnly dir="ltr" className="opacity-75" />
              <p className="text-xs text-muted-foreground">{ar ? 'البريد مرتبط بحساب تسجيل الدخول ولا يتغير من هنا.' : 'Your sign-in email is managed by account authentication.'}</p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="profile-display-name">{ar ? 'الاسم الظاهر' : 'Display name'}</Label>
              <Input id="profile-display-name" value={displayName} onChange={event => setDisplayName(event.target.value)} minLength={2} maxLength={60} required />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="profile-username">{ar ? 'اسم المستخدم' : 'Username'}</Label>
              <Input id="profile-username" value={username} onChange={event => setUsername(event.target.value)} minLength={3} maxLength={24} dir="ltr" autoCapitalize="none" required />
              <p className="text-xs text-muted-foreground">{ar ? '3–24 حرفًا إنجليزيًا أو رقمًا أو شرطة سفلية.' : '3–24 letters, numbers or underscores.'}</p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="profile-bio">{ar ? 'نبذة قصيرة' : 'Short bio'}</Label>
              <Textarea id="profile-bio" value={bio} onChange={event => setBio(event.target.value)} maxLength={160} rows={3} placeholder={ar ? 'اكتب نبذة بسيطة عنك…' : 'A little about you…'} />
              <p className="text-end text-xs text-muted-foreground">{bio.length}/160</p>
            </div>
            {error ? <p role="alert" className="rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">{error}</p> : null}
            {success ? <p role="status" className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3 text-sm text-emerald-600">{success}</p> : null}
            <Button type="submit" disabled={saving} className="w-full sm:w-auto">{saving ? (ar ? 'جاري الحفظ…' : 'Saving…') : (ar ? 'حفظ التعديلات' : 'Save changes')}</Button>
          </form>
        )}
      </Card>
      <SectionLinks basePath="/profile" sections={PROFILE_SECTIONS} />
    </div>
  )
}
