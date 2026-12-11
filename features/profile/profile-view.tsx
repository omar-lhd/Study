'use client'

import { useCallback, useEffect, useState, type FormEvent, type ChangeEvent } from 'react'
import { createPortal } from 'react-dom'
import { SocialBrandIcon } from '@/components/ui/social-brand-icon'
import { Camera, ExternalLink, Link2, X } from 'lucide-react'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/headers'
import { Input, Label, Textarea } from '@/components/ui/field'
import { usePreferences } from '@/components/providers/preferences-provider'
import { cloudRest, getValidCloudSession } from '@/lib/chats/cloud-client'
import { listMyStudyCommunities, listCommunityMemberProfiles, listMyStudyBonds, inviteStudyBondPartner, acceptStudyBond, leaveStudyBond, subscribeMyStudyBondsRealtime } from '@/features/study/sessions/use-sessions'

type Profile = { id: string; display_name: string; username: string | null; bio: string | null; created_at?: string | null }
type PublicDetails = { user_id: string; avatar_data: string | null; banner_data: string | null; social_links: SocialLink[] }
type SocialLink = { platform: string; url: string }
type BondRow = { id: string; member_low: string; member_high: string; status: 'pending'|'active'|'paused'|'ended'; level: number; xp_total: number; cycle_hours: 48; next_deadline_at: string|null; created_by: string; ended_at: string|null }
type BondPeer = { id: string; display_name: string; username: string|null; avatar_url: string|null }

function detectSocialPlatform(value: string) {
  try {
    const host = new URL(value.startsWith('http') ? value : 'https://' + value).hostname.toLowerCase().replace(/^www\./,'')
    if (host.includes('instagram.com')) return 'instagram'
    if (host.includes('tiktok.com')) return 'tiktok'
    if (host.includes('facebook.com') || host === 'fb.com') return 'facebook'
    if (host.includes('wa.me') || host.includes('whatsapp.com')) return 'whatsapp'
    if (host.includes('t.me') || host.includes('telegram.me')) return 'telegram'
    if (host.includes('snapchat.com')) return 'snapchat'
    if (host === 'x.com' || host.includes('twitter.com')) return 'x'
  } catch {}
  return ''
}
function SocialIcon({ platform }: { platform: string }) { return <SocialBrandIcon platform={platform} className="size-4" /> }
async function readProfileImage(event: ChangeEvent<HTMLInputElement>, setter: (value: string) => void) {
  const file = event.target.files?.[0]
  if (!file) return
  event.target.value = ''
  if (!file.type.startsWith('image/') || file.size > 8_000_000) return
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) return
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    setter(canvas.toDataURL('image/webp', 0.78))
  } catch {}
}

export function ProfileView() {
  const { locale } = usePreferences()
  const ar = locale === 'ar'
  const [email, setEmail] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [username, setUsername] = useState('')
  const [bio, setBio] = useState('')
  const [avatarUrl, setAvatarUrl] = useState('')
  const [bannerUrl, setBannerUrl] = useState('')
  const [socialLinks, setSocialLinks] = useState<SocialLink[]>([])
  const [socialUrl, setSocialUrl] = useState('')
  const [socialPlatform, setSocialPlatform] = useState('instagram')
  const [platformPickerOpen, setPlatformPickerOpen] = useState(false)
  const [joinedAt, setJoinedAt] = useState('')
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewExpanded, setPreviewExpanded] = useState(false)
  const [previewTouchStartY, setPreviewTouchStartY] = useState(0)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [bondUserId, setBondUserId] = useState('')
  const [bondRows, setBondRows] = useState<BondRow[]>([])
  const [bondPeers, setBondPeers] = useState<BondPeer[]>([])
  const [selectedPartnerId, setSelectedPartnerId] = useState('')
  const [bondLoading, setBondLoading] = useState(true)
  const [bondBusy, setBondBusy] = useState(false)
  const [bondError, setBondError] = useState('')
  const [bondSuccess, setBondSuccess] = useState('')

  const refreshBonds = useCallback(async () => {
    const session = await getValidCloudSession()
    const [communities, bonds] = await Promise.all([listMyStudyCommunities(), listMyStudyBonds()])
    const peopleById = new Map<string, BondPeer>()
    const communityPeople = await Promise.all(communities.map(group => listCommunityMemberProfiles(group.id)))
    for (const person of communityPeople.flat()) {
      if (person.id !== session.user.id) peopleById.set(person.id, person)
    }
    setBondUserId(session.user.id)
    setBondPeers([...peopleById.values()].sort((a,b) => a.display_name.localeCompare(b.display_name)))
    setBondRows(bonds)
    setBondError('')
  }, [])

  useEffect(() => {
    let active = true
    const load = async () => {
      try {
        const session = await getValidCloudSession()
        const rows = await cloudRest<Profile[]>(
          `profiles?select=id,display_name,username,bio,created_at&id=eq.${encodeURIComponent(session.user.id)}&limit=1`
        )
        if (!active) return
        setEmail(session.user.email ?? '')
        const profile = rows[0]
        if (profile) {
          setDisplayName(profile.display_name ?? '')
          setUsername(profile.username ?? '')
          setBio(profile.bio ?? '')
          const details = await cloudRest<PublicDetails[]>('profile_public_details?select=user_id,avatar_data,banner_data,social_links&user_id=eq.' + encodeURIComponent(session.user.id) + '&limit=1')
          const publicDetails = details[0]
          setAvatarUrl(publicDetails?.avatar_data ?? '')
          setBannerUrl(publicDetails?.banner_data ?? '')
          setSocialLinks(Array.isArray(publicDetails?.social_links) ? publicDetails.social_links : [])
          setJoinedAt(profile.created_at ?? '')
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

  useEffect(() => {
    let active = true
    const refresh = () => {
      void refreshBonds().catch(() => {
        if (active) setBondError(ar ? 'تعذر تحميل روابط المذاكرة. حاول تحديث القائمة.' : 'Could not load Study Bonds. Try refreshing the list.')
      }).finally(() => { if (active) setBondLoading(false) })
    }
    refresh()
    const stopRealtime = subscribeMyStudyBondsRealtime(refresh)
    const interval = window.setInterval(() => { if (document.visibilityState === 'visible' && navigator.onLine) refresh() }, 3 * 60_000)
    const onVisible = () => { if (document.visibilityState === 'visible' && navigator.onLine) refresh() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onVisible)
    return () => { active = false; stopRealtime(); window.clearInterval(interval); document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('online', onVisible) }
  }, [ar, refreshBonds])

  async function runBondAction(action: 'invite'|'accept'|'leave', bondId?: string) {
    setBondBusy(true); setBondError(''); setBondSuccess('')
    try {
      if (action === 'invite') {
        if (!selectedPartnerId) throw new Error('PARTNER_REQUIRED')
        await inviteStudyBondPartner(selectedPartnerId)
        setSelectedPartnerId('')
        setBondSuccess(ar ? 'تم إرسال دعوة رابط المذاكرة.' : 'Study Bond invitation sent.')
      } else if (action === 'accept' && bondId) {
        await acceptStudyBond(bondId)
        setBondSuccess(ar ? 'تم قبول الدعوة. رابط المذاكرة نشط الآن.' : 'Invitation accepted. Your Study Bond is now active.')
      } else if (action === 'leave' && bondId) {
        if (!window.confirm(ar ? 'هل تريد إنهاء رابط المذاكرة؟' : 'End this Study Bond?')) return
        await leaveStudyBond(bondId)
        setBondSuccess(ar ? 'تم إنهاء رابط المذاكرة.' : 'Study Bond ended.')
      }
      await refreshBonds()
    } catch (cause) {
      const code = cause instanceof Error ? cause.message : ''
      setBondError(code === 'BOND_ALREADY_ENDED'
        ? (ar ? 'انتهى رابط سابق مع هذا العضو ولا يمكن إعادة فتحه.' : 'A previous bond with this member has ended and cannot be reopened.')
        : code === 'BOND_INVITE_NOT_AVAILABLE'
          ? (ar ? 'الدعوة لم تعد متاحة أو لا تخص حسابك.' : 'That invitation is no longer available or does not belong to your account.')
          : code === 'PARTNER_REQUIRED'
            ? (ar ? 'اختار عضوًا أولًا.' : 'Choose a member first.')
            : (ar ? 'تعذر تنفيذ العملية. حدّث القائمة وحاول مرة أخرى.' : 'Could not complete the action. Refresh and try again.'))
    } finally { setBondBusy(false) }
  }

  function addSocialLink() {
    const url = socialUrl.trim()
    const detected = detectSocialPlatform(url)
    if (!detected || socialLinks.some(item => item.platform === detected)) return
    try {
      const normalized = new URL(url.startsWith('http') ? url : 'https://' + url).toString()
      setSocialLinks(items => [...items, { platform: detected, url: normalized }])
      setSocialUrl('')
    } catch {}
  }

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
      await cloudRest<PublicDetails[]>('profile_public_details?on_conflict=user_id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify({ user_id: session.user.id, avatar_data: avatarUrl || null, banner_data: bannerUrl || null, social_links: socialLinks, updated_at: new Date().toISOString() }),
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
        title={ar ? 'الملف الشخصي' : 'Profile'}
        description={ar ? 'حدّث المعلومات الشخصية الظاهرة لباقي المستخدمين.' : 'Update the personal information other people can see.'}
      />
      <Card variant="panel" className="space-y-5">
        <div className="overflow-hidden rounded-2xl border border-white/10 bg-slate-950/20">
          <label className="profile-banner relative flex h-36 cursor-pointer items-center justify-center overflow-hidden sm:h-44" style={bannerUrl ? { backgroundImage: 'linear-gradient(90deg,rgba(10,13,28,.22),rgba(10,13,28,.42)),url(' + bannerUrl + ')' } : undefined}>
            <span className="rounded-full border border-white/20 bg-slate-950/45 px-3 py-2 text-xs font-semibold text-white backdrop-blur-md"><Camera className="me-1 inline size-4" />{ar ? 'تغيير الغلاف' : 'Change banner'}</span>
            <input aria-label={ar ? 'اختيار صورة الغلاف' : 'Choose banner image'} className="sr-only" type="file" accept="image/*" onChange={event => void readProfileImage(event, setBannerUrl)} />
          </label>
          <div className="-mt-12 flex flex-col items-center px-4 pb-5 text-center">
            <label className="profile-avatar-upload relative mb-3 cursor-pointer rounded-full p-1">
              {avatarUrl ? <img src={avatarUrl} alt="" className="size-24 rounded-full border-4 border-card object-cover shadow-xl" /> : <Avatar name={displayName || (ar ? 'عضو' : 'Member')} size="xl" />}
              <span className="absolute bottom-1 end-1 grid size-8 place-items-center rounded-full border-2 border-card bg-primary text-white"><Camera className="size-4" /></span>
              <input aria-label={ar ? 'تغيير الصورة الشخصية' : 'Change profile photo'} className="sr-only" type="file" accept="image/*" onChange={event => void readProfileImage(event, setAvatarUrl)} />
            </label>
            <p className="text-xl font-bold">{displayName || (ar ? 'ملفك الشخصي' : 'Your profile')}</p>
            <p className="mt-1 text-sm text-muted-foreground" dir="ltr">@{username || 'username'}</p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => { setPreviewExpanded(false); setPreviewOpen(true) }}>{ar ? 'الملف العام' : 'Public profile'} <ExternalLink /></Button>
              <span className="rounded-full border border-border/70 bg-background/35 px-3 py-2 text-xs text-muted-foreground">{ar ? 'معاينة مباشرة' : 'Live preview'}</span>
            </div>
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
            <div className="grid gap-3 rounded-2xl border border-border/70 bg-background/25 p-4">
              <div><h3 className="font-semibold">{ar ? 'روابط التواصل' : 'Social links'}</h3><p className="mt-1 text-xs text-muted-foreground">{ar ? 'أضف حساباتك، وسيتم التعرف على المنصة من الرابط ومنع تكرارها.' : 'Add your social accounts. Platforms are detected from URLs and duplicates are blocked.'}</p></div>
              <div className="flex min-w-0 items-center gap-2">
                <div className="relative shrink-0">
                  <button type="button" aria-label={ar ? 'اختيار أيقونة المنصة' : 'Choose platform icon'} aria-expanded={platformPickerOpen}
                    onClick={() => setPlatformPickerOpen(value => !value)}
                    className="grid size-12 place-items-center rounded-xl border border-border bg-card text-foreground shadow-sm transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <SocialIcon platform={socialPlatform} />
                  </button>
                  {platformPickerOpen ? <div role="group" aria-label={ar ? 'منصات التواصل' : 'Social platforms'}
                    className="absolute bottom-full start-0 z-30 mb-2 grid w-64 grid-cols-4 gap-2 rounded-2xl border border-border bg-card p-3 shadow-2xl">
                    {(['instagram','tiktok','facebook','whatsapp','telegram','snapchat','x'] as const).map(platform => {
                      const alreadyAdded = socialLinks.some(item => item.platform === platform)
                      return <button key={platform} type="button" disabled={alreadyAdded} aria-label={platform} title={platform}
                        onClick={() => { setSocialPlatform(platform); setPlatformPickerOpen(false) }}
                        className={'grid size-11 place-items-center rounded-xl border transition-colors ' + (socialPlatform === platform ? 'border-primary bg-primary/15 text-primary' : 'border-border bg-background text-foreground hover:border-primary/50') + (alreadyAdded ? ' opacity-35' : '')}>
                        <SocialIcon platform={platform} />
                      </button>
                    })}
                  </div> : null}
                </div>
                <Input className="min-w-0 flex-1" value={socialUrl} onChange={event => { const value=event.target.value; setSocialUrl(value); const detected=detectSocialPlatform(value); if(detected) { setSocialPlatform(detected); setPlatformPickerOpen(false) } }} placeholder="https://…" dir="ltr" />
                <Button type="button" variant="outline" onClick={addSocialLink} disabled={!socialUrl.trim()}>{ar ? 'إضافة' : 'Add'}</Button>
              </div>
              {socialLinks.length ? <div className="flex flex-wrap gap-2">{socialLinks.map(link => <span key={link.platform} className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-2 text-xs"><SocialIcon platform={link.platform} />{link.platform}<button type="button" aria-label={'Remove ' + link.platform} onClick={() => setSocialLinks(items => items.filter(item => item.platform !== link.platform))}><X className="size-3.5" /></button></span>)}</div> : <p className="text-xs text-muted-foreground">{ar ? 'لم تضف روابط بعد.' : 'No social links added yet.'}</p>}
            </div>
            {error ? <p role="alert" className="rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">{error}</p> : null}
            {success ? <p role="status" className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3 text-sm text-emerald-600">{success}</p> : null}
            <Button type="submit" disabled={saving} className="w-full sm:w-auto">{saving ? (ar ? 'جاري الحفظ…' : 'Saving…') : (ar ? 'حفظ التعديلات' : 'Save changes')}</Button>
          </form>
        )}
      </Card>
      {previewOpen ? createPortal(<div className="profile-preview-backdrop fixed inset-0 z-[9999] flex items-end justify-center bg-slate-950/75 p-0" onClick={() => setPreviewOpen(false)}>
        <section role="dialog" aria-modal="true" aria-label={ar ? 'الملف العام' : 'Public profile'} className={"profile-preview-sheet w-full max-w-2xl overflow-hidden rounded-t-[2rem] border border-white/15 bg-card shadow-2xl " + (previewExpanded ? 'profile-preview-expanded' : '')} onClick={event => event.stopPropagation()}>
          <button type="button" className="flex w-full flex-col items-center gap-2 py-3" onClick={() => setPreviewExpanded(value => !value)} onTouchStart={event => setPreviewTouchStartY(event.touches[0]?.clientY ?? 0)} onTouchEnd={event => { const end = event.changedTouches[0]?.clientY ?? previewTouchStartY; if (previewTouchStartY - end > 36) setPreviewExpanded(true); else if (end - previewTouchStartY > 36) setPreviewExpanded(false) }} aria-label={ar ? 'توسيع أو تصغير الملف' : 'Expand or collapse profile'}><span className="h-1.5 w-12 rounded-full bg-muted-foreground/45" /><span className="text-[11px] text-muted-foreground">{previewExpanded ? (ar ? 'اضغط للتصغير' : 'Tap to collapse') : (ar ? 'اسحب لأعلى أو اضغط للتوسيع' : 'Swipe up or tap to expand')}</span></button>
          <div className="max-h-[78dvh] overflow-y-auto">
            <div className="h-36 bg-cover bg-center" style={bannerUrl ? {backgroundImage:'linear-gradient(90deg,rgba(10,13,28,.2),rgba(10,13,28,.4)),url(' + bannerUrl + ')'} : undefined} />
            <div className="-mt-12 flex flex-col items-center px-6 pb-8 text-center">
              {avatarUrl ? <img src={avatarUrl} alt="" className="size-24 rounded-full border-4 border-card object-cover shadow-xl" /> : <Avatar name={displayName || 'Member'} size="xl" />}
              <h2 className="mt-3 text-2xl font-bold">{displayName || (ar ? 'عضو' : 'Member')}</h2><p className="mt-1 text-sm text-muted-foreground" dir="ltr">@{username}</p>
              {bio ? <p className="mt-4 max-w-lg text-sm leading-7 text-muted-foreground">{bio}</p> : null}
              <div className="mt-5 flex flex-wrap justify-center gap-3">{joinedAt ? <span className="rounded-full border border-border px-3 py-2 text-xs text-muted-foreground">◷ {new Intl.DateTimeFormat(ar?'ar-EG':'en-US',{month:'short',year:'numeric'}).format(new Date(joinedAt))}</span> : null}{socialLinks.map(link => <a key={link.platform} href={link.url} target="_blank" rel="noreferrer" aria-label={link.platform} className="grid size-11 place-items-center rounded-full border border-border bg-background/50 text-primary transition hover:-translate-y-1 hover:border-primary/50"><SocialIcon platform={link.platform} /></a>)}</div>
            </div>
          </div>
        </section>
      </div>, document.body) : null}
      <Card variant="panel" className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold">{ar ? 'روابط المذاكرة' : 'Study Bonds'}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{ar ? 'اربط حسابك بصديق للمذاكرة المشتركة. الدعوات والروابط ظاهرة للطرفين فقط.' : 'Connect with a study partner. Invitations and bonds are visible only to the two people involved.'}</p>
        </div>
        {bondLoading ? <p className="text-sm text-muted-foreground">{ar ? 'جاري تحميل الروابط…' : 'Loading Study Bonds…'}</p> : bondError && bondRows.length === 0 ? <p role="alert" className="text-sm text-danger">{bondError}</p> : null}
        {!bondLoading && bondRows.length === 0 ? <p className="rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">{ar ? 'لسه مفيش روابط مذاكرة. اختار صديقًا من أعضاء مجموعاتك وابعث له دعوة.' : 'No Study Bonds yet. Choose a member of one of your study groups and send an invitation.'}</p> : null}
        <div className="space-y-2">
          {bondRows.map(bond => {
            const partnerId = bond.member_low === bondUserId ? bond.member_high : bond.member_low
            const partner = bondPeers.find(person => person.id === partnerId)
            const incoming = bond.status === 'pending' && bond.created_by !== bondUserId
            const outgoing = bond.status === 'pending' && bond.created_by === bondUserId
            return <div key={bond.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3">
              <div className="flex min-w-0 items-center gap-3">
                <Avatar name={partner?.display_name || (ar ? 'عضو' : 'Study partner')} size="md" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{partner?.display_name || (ar ? 'عضو في المجتمع' : 'Community member')}</p>
                  <p className="text-xs text-muted-foreground">{bond.status === 'active' ? (ar ? 'رابط نشط' : 'Active bond') : incoming ? (ar ? 'دعوة واردة' : 'Incoming invitation') : outgoing ? (ar ? 'تم إرسال الدعوة' : 'Invitation sent') : (ar ? 'منتهي' : 'Ended')}</p>
                </div>
              </div>
              {incoming ? <Button size="sm" disabled={bondBusy} onClick={() => void runBondAction('accept', bond.id)}>{ar ? 'قبول الدعوة' : 'Accept invitation'}</Button> : bond.status === 'active' ? <Button size="sm" variant="outline" disabled={bondBusy} onClick={() => void runBondAction('leave', bond.id)}>{ar ? 'إنهاء الرابط' : 'End bond'}</Button> : null}
            </div>
          })}
        </div>
        <form className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]" onSubmit={event => { event.preventDefault(); void runBondAction('invite') }}>
          <div className="grid gap-1.5">
            <Label htmlFor="study-bond-partner">{ar ? 'اختار صديقًا من مجموعاتك' : 'Choose a study-group member'}</Label>
            <select id="study-bond-partner" value={selectedPartnerId} onChange={event => setSelectedPartnerId(event.target.value)} className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm" disabled={bondLoading || bondBusy}>
              <option value="">{ar ? 'اختار عضوًا…' : 'Select a member…'}</option>
              {bondPeers.filter(person => !bondRows.some(bond => (bond.member_low === person.id || bond.member_high === person.id))).map(person => <option key={person.id} value={person.id}>{person.display_name}{person.username ? ' · @' + person.username : ''}</option>)}
            </select>
          </div>
          <div className="flex items-end"><Button type="submit" disabled={!selectedPartnerId || bondBusy || bondLoading}>{bondBusy ? (ar ? 'جاري التنفيذ…' : 'Working…') : (ar ? 'إرسال دعوة' : 'Send invitation')}</Button></div>
        </form>
        {bondError ? <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger"><span>{bondError}</span><Button type="button" size="sm" variant="outline" disabled={bondBusy} onClick={() => { setBondLoading(true); void refreshBonds().catch(() => setBondError(ar ? 'تعذر تحميل روابط المذاكرة.' : 'Could not refresh Study Bonds.')).finally(() => setBondLoading(false)) }}>{ar ? 'إعادة المحاولة' : 'Retry'}</Button></div> : null}
        {bondSuccess ? <p role="status" className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3 text-sm text-emerald-600">{bondSuccess}</p> : null}
      </Card>
    </div>
  )
}