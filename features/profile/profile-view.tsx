'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/headers'
import { Input, Label, Textarea } from '@/components/ui/field'
import { usePreferences } from '@/components/providers/preferences-provider'
import { cloudRest, getValidCloudSession } from '@/lib/chats/cloud-client'
import { listMyStudyCommunities, listCommunityMemberProfiles, listMyStudyBonds, inviteStudyBondPartner, acceptStudyBond, leaveStudyBond, subscribeMyStudyBondsRealtime } from '@/features/study/sessions/use-sessions'
import { ProgressionSummary } from './progression-summary'
import { getLevelProgress } from '@/lib/progression/economy'

type Profile = { id: string; display_name: string; username: string | null; bio: string | null }
type BondRow = { id: string; member_low: string; member_high: string; status: 'pending'|'active'|'paused'|'ended'; level: number; xp_total: number; cycle_hours: 48; next_deadline_at: string|null; created_by: string; ended_at: string|null }
type BondPeer = { id: string; display_name: string; username: string|null; avatar_url: string|null }
type BondMission = { bond_id: string; mission_key: string; title: Record<string,string>; goal_config: Record<string,unknown>; progress: Record<string,unknown>; completed_at: string|null }
type BondUpgrade = { bond_id: string; upgrade_key: string; unlocked_at: string }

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
  const [bondUserId, setBondUserId] = useState('')
  const [bondRows, setBondRows] = useState<BondRow[]>([])
  const [bondMissions, setBondMissions] = useState<BondMission[]>([])
  const [bondUpgrades, setBondUpgrades] = useState<BondUpgrade[]>([])
  const [bondPeers, setBondPeers] = useState<BondPeer[]>([])
  const [selectedPartnerId, setSelectedPartnerId] = useState('')
  const [bondLoading, setBondLoading] = useState(true)
  const [bondBusy, setBondBusy] = useState(false)
  const [bondError, setBondError] = useState('')
  const [bondSuccess, setBondSuccess] = useState('')

  const refreshBonds = useCallback(async () => {
    const session = await getValidCloudSession()
    const [communities, bonds] = await Promise.all([listMyStudyCommunities(), listMyStudyBonds()])
    const activeBondIds = bonds.filter(bond => bond.status === 'active').map(bond => bond.id)
    const bondFilter = activeBondIds.length ? 'in.(' + activeBondIds.join(',') + ')' : 'in.(00000000-0000-0000-0000-000000000000)'
    const [missions, upgrades] = await Promise.all([
      cloudRest<BondMission[]>('study_bond_missions?select=bond_id,mission_key,title,goal_config,progress,completed_at&bond_id=' + bondFilter).catch(() => []),
      cloudRest<BondUpgrade[]>('study_bond_upgrades?select=bond_id,upgrade_key,unlocked_at&bond_id=' + bondFilter).catch(() => []),
    ])
    const peopleById = new Map<string, BondPeer>()
    const communityPeople = await Promise.all(communities.map(group => listCommunityMemberProfiles(group.id)))
    for (const person of communityPeople.flat()) {
      if (person.id !== session.user.id) peopleById.set(person.id, person)
    }
    setBondUserId(session.user.id)
    setBondPeers([...peopleById.values()].sort((a,b) => a.display_name.localeCompare(b.display_name)))
    setBondRows(bonds)
    setBondMissions(missions)
    setBondUpgrades(upgrades)
    setBondError('')
  }, [])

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

  useEffect(() => {
    let active = true
    const refresh = () => {
      void refreshBonds().catch(() => {
        if (active) setBondError(ar ? 'تعذر تحميل روابط المذاكرة. حاول تحديث القائمة.' : 'Could not load Study Bonds. Try refreshing the list.')
      }).finally(() => { if (active) setBondLoading(false) })
    }
    refresh()
    const stopRealtime = subscribeMyStudyBondsRealtime(refresh)
    const interval = window.setInterval(refresh, 30_000)
    return () => { active = false; stopRealtime(); window.clearInterval(interval) }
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
      <ProgressionSummary />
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
                  {bond.status === 'active' ? <p className="mt-1 text-xs font-medium text-primary">{(ar ? 'المستوى ' : 'Level ') + bond.level} · {bond.xp_total} Bond XP</p> : null}
                </div>
              </div>
              {incoming ? <Button size="sm" disabled={bondBusy} onClick={() => void runBondAction('accept', bond.id)}>{ar ? 'قبول الدعوة' : 'Accept invitation'}</Button> : bond.status === 'active' ? <Button size="sm" variant="outline" disabled={bondBusy} onClick={() => void runBondAction('leave', bond.id)}>{ar ? 'إنهاء الرابط' : 'End bond'}</Button> : null}
              {bond.status === 'active' ? <div className="w-full space-y-2">
                <div className="h-1.5 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary" style={{width:getLevelProgress(bond.xp_total).progress + '%'}}/></div>
                {bondMissions.filter(mission => mission.bond_id === bond.id).map(mission => {
                  const target = Number(mission.goal_config.target_count ?? 0)
                  const progress = Number(mission.progress.joint_sessions ?? 0)
                  const title = mission.title[ar ? 'ar' : 'en'] || mission.title.en || mission.mission_key
                  return <p key={mission.mission_key} className="text-xs text-muted-foreground">{title} · {progress}/{target} {mission.completed_at ? '✓' : ''}</p>
                })}
                {bondUpgrades.filter(upgrade => upgrade.bond_id === bond.id).length ? <div className="flex flex-wrap gap-1.5">{bondUpgrades.filter(upgrade => upgrade.bond_id === bond.id).map(upgrade => <span key={upgrade.upgrade_key} className="rounded-full border border-primary/20 bg-primary/5 px-2 py-1 text-[10px] text-primary">{upgrade.upgrade_key.replaceAll('_',' ')}</span>)}</div> : null}
              </div> : null}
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
        <p className="text-xs text-muted-foreground">{ar ? 'تمنح الجلسة الجماعية ١٥ XP بعد ١٥ دقيقة حضور موثق (٣ مكافآت كحد أقصى خلال ٢٤ ساعة). ويحصل رابط المذاكرة على ١٠ Bond XP عندما يحضر الطرفان الجلسة نفسها ١٥ دقيقة على الأقل.' : 'A shared session earns 15 XP after 15 verified attendance minutes (up to three awards per 24 hours). A Study Bond earns 10 Bond XP when both partners attend the same session for at least 15 minutes.'}</p>
      </Card>
    </div>
  )
}
