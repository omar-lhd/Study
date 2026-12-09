'use client'

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { ArrowLeft, CalendarClock, Plus, RefreshCw, ShieldCheck, Swords, Users, UserPlus } from 'lucide-react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input, Label, Textarea } from '@/components/ui/field'
import { PageHeader } from '@/components/ui/headers'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states'
import { usePreferences } from '@/components/providers/preferences-provider'
import { cloudRest, getValidCloudSession } from '@/lib/chats/cloud-client'
import { subscribeMyStudyChallengesRealtime } from '@/features/study/sessions/use-sessions'
import { validateChallengeDetails, validateTeamDetails } from '@/lib/community/validation'

type Team = { id: string; name: string; description: string; created_by: string; created_at: string; member_count: number; joined: boolean }
type TeamRole = { team_id: string; member_role: 'owner'|'moderator'|'member' }
type Challenge = { id: string; team_id: string|null; created_by: string; title: string; description: string; starts_at: string; ends_at: string; status: 'draft'|'active'|'completed'|'canceled'; goal_config: Record<string, unknown>; reward_config: Record<string, unknown>; created_at: string }
type ChallengeParticipant = { challenge_id: string; user_id: string; progress: Record<string, unknown>; completed_at: string | null }

function localDateTime(offsetDays = 0) {
  const date = new Date(Date.now() + offsetDays * 86_400_000)
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset())
  return date.toISOString().slice(0, 16)
}

export function CommunityChallengesView() {
  const { locale } = usePreferences()
  const ar = locale === 'ar'
  const [userId, setUserId] = useState('')
  const [teams, setTeams] = useState<Team[]>([])
  const [roles, setRoles] = useState<Record<string, TeamRole['member_role']>>({})
  const [challenges, setChallenges] = useState<Challenge[]>([])
  const [joinedChallengeIds, setJoinedChallengeIds] = useState<string[]>([])
  const [challengeProgress, setChallengeProgress] = useState<Record<string, ChallengeParticipant>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [teamName, setTeamName] = useState('')
  const [teamDescription, setTeamDescription] = useState('')
  const [challengeTitle, setChallengeTitle] = useState('')
  const [challengeDescription, setChallengeDescription] = useState('')
  const [challengeTeamId, setChallengeTeamId] = useState('')
  const [challengeMetric, setChallengeMetric] = useState<'sessions' | 'shared_study_minutes'>('shared_study_minutes')
  const [challengeTarget, setChallengeTarget] = useState('')
  const [startsAt, setStartsAt] = useState(localDateTime())
  const [endsAt, setEndsAt] = useState(localDateTime(7))
  const [teamFormOpen, setTeamFormOpen] = useState(false)
  const [challengeFormOpen, setChallengeFormOpen] = useState(false)

  const load = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError('')
    try {
      const session = await getValidCloudSession()
      const [visibleTeams, visibleChallenges, memberships] = await Promise.all([
        cloudRest<Team[]>('rpc/list_visible_study_teams', { method: 'POST', body: '{}' }),
        cloudRest<Challenge[]>('study_challenges?select=id,team_id,created_by,title,description,starts_at,ends_at,status,goal_config,reward_config,created_at&order=starts_at.desc&limit=100'),
        cloudRest<TeamRole[]>(`study_team_members?select=team_id,member_role&user_id=eq.${encodeURIComponent(session.user.id)}&left_at=is.null`),
      ])
      const participants = visibleChallenges.length
        ? await cloudRest<ChallengeParticipant[]>(`study_challenge_participants?select=challenge_id,user_id,progress,completed_at&user_id=eq.${encodeURIComponent(session.user.id)}`)
        : []
      setUserId(session.user.id)
      setTeams(visibleTeams)
      setRoles(Object.fromEntries(memberships.map(row => [row.team_id, row.member_role])))
      setChallenges(visibleChallenges)
      setJoinedChallengeIds(participants.filter(row => row.user_id === session.user.id).map(row => row.challenge_id))
      setChallengeProgress(Object.fromEntries(participants.map(row => [row.challenge_id, row])))
    } catch {
      setError(ar ? 'تعذر تحميل الفرق والتحديات. تحقق من الاتصال وحاول مرة أخرى.' : 'Could not load teams and challenges. Check your connection and retry.')
    } finally {
      if (showLoading) setLoading(false)
    }
  }, [ar])

  useEffect(() => {
    const initial = window.setTimeout(() => void load(true), 0)
    const timer = window.setInterval(() => void load(), 30_000)
    const unsubscribeRealtime = subscribeMyStudyChallengesRealtime(() => void load())
    const refresh = () => { if (document.visibilityState === 'visible') void load() }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearTimeout(initial)
      window.clearInterval(timer)
      unsubscribeRealtime()
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [load])

  const teamById = useMemo(() => new Map(teams.map(team => [team.id, team])), [teams])
  const creatableTeams = teams.filter(team => team.joined && (roles[team.id] === 'owner' || roles[team.id] === 'moderator'))

  async function createTeam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true); setError(''); setSuccess('')
    try {
      const clean = validateTeamDetails({ name: teamName, description: teamDescription })
      await cloudRest('rpc/create_study_team', { method: 'POST', body: JSON.stringify({ p_name: clean.name, p_description: clean.description }) })
      setTeamName(''); setTeamDescription(''); setTeamFormOpen(false)
      setSuccess(ar ? 'تم إنشاء الفريق.' : 'Team created.')
      await load()
    } catch (cause) {
      const code = cause instanceof Error ? cause.message : ''
      setError(code.includes('APPROVED_COMMUNITY_MEMBERSHIP_REQUIRED')
        ? (ar ? 'يجب أن تكون عضوًا معتمدًا في المجتمع لإنشاء فريق.' : 'An approved community membership is required to create a team.')
        : code.includes('TEAM_DETAILS_INVALID')
          ? (ar ? 'اسم الفريق من حرفين إلى 60 حرفًا والوصف حتى 600 حرف.' : 'Team name must be 2–60 characters and description up to 600 characters.')
          : (ar ? 'تعذر إنشاء الفريق. حاول مرة أخرى.' : 'Could not create the team. Please retry.'))
    } finally { setSaving(false) }
  }

  async function joinTeam(teamId: string) {
    setBusyId(teamId); setError(''); setSuccess('')
    try {
      await cloudRest('rpc/join_study_team', { method: 'POST', body: JSON.stringify({ p_team_id: teamId }) })
      setSuccess(ar ? 'انضممت إلى الفريق.' : 'You joined the team.')
      await load()
    } catch (cause) {
      const code = cause instanceof Error ? cause.message : ''
      setError(code.includes('TEAM_COMMUNITY_MEMBERSHIP_REQUIRED')
        ? (ar ? 'هذا الفريق غير متاح خارج مجتمع أعضائه.' : 'This team is not available outside its shared community.')
        : (ar ? 'تعذر الانضمام إلى الفريق. حدّث القائمة وحاول مجددًا.' : 'Could not join the team. Refresh and try again.'))
    } finally { setBusyId('') }
  }

  async function createChallenge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true); setError(''); setSuccess('')
    try {
      const clean = validateChallengeDetails({ title: challengeTitle, description: challengeDescription, startsAt, endsAt })
      const target = Number(challengeTarget)
      const maxTarget = challengeMetric === 'sessions' ? 10_000 : 100_000
      if (!Number.isSafeInteger(target) || target < 1 || target > maxTarget) throw new Error('CHALLENGE_GOAL_INVALID')
      const goalConfig = challengeMetric === 'sessions'
        ? { metric: 'sessions', target_count: target }
        : { metric: 'shared_study_minutes', target_minutes: target }
      await cloudRest('rpc/create_study_challenge', {
        method: 'POST',
        body: JSON.stringify({
          p_team_id: challengeTeamId || null,
          p_title: clean.title,
          p_description: clean.description,
          p_goal_config: goalConfig,
          p_scoring_config: {},
          p_reward_config: { points: null, requires_approval: true },
          p_starts_at: clean.startsAt,
          p_ends_at: clean.endsAt,
        }),
      })
      setChallengeTitle(''); setChallengeDescription(''); setChallengeTeamId(''); setChallengeTarget(''); setChallengeMetric('shared_study_minutes')
      setChallengeFormOpen(false)
      setSuccess(ar ? 'تم إنشاء التحدي. لم تُفعّل نقاط أو مكافآت.' : 'Challenge created. No points or rewards were enabled.')
      await load()
    } catch (cause) {
      const code = cause instanceof Error ? cause.message : ''
      setError(code.includes('TEAM_MANAGER_REQUIRED')
        ? (ar ? 'إنشاء تحديات الفريق متاح للمالك أو المشرف فقط.' : 'Only a team owner or moderator can create a team challenge.')
        : code.includes('CHALLENGE_DETAILS_INVALID')
          ? (ar ? 'راجع العنوان والوصف وتأكد أن تاريخ النهاية بعد البداية.' : 'Check the title, description and ensure the end date is after the start.')
          : code.includes('CHALLENGE_GOAL_INVALID')
            ? (ar ? 'أدخل هدفًا صحيحًا أكبر من صفر.' : 'Enter a valid goal greater than zero.')
            : code.includes('CHALLENGE_REWARD_NOT_APPROVED')
              ? (ar ? 'المكافآت غير متاحة حتى اعتماد قواعدها.' : 'Rewards are unavailable until their rules are approved.')
              : (ar ? 'تعذر إنشاء التحدي. قد لا تملك صلاحية إدارة هذا الفريق.' : 'Could not create the challenge. You may not have permission to manage this team.'))
    } finally { setSaving(false) }
  }

  async function joinChallenge(challengeId: string) {
    setBusyId(challengeId); setError(''); setSuccess('')
    try {
      await cloudRest('rpc/join_study_challenge', { method: 'POST', body: JSON.stringify({ p_challenge_id: challengeId }) })
      setSuccess(ar ? 'انضممت إلى التحدي.' : 'You joined the challenge.')
      await load()
    } catch {
      setError(ar ? 'التحدي مغلق أو لم تعد تملك صلاحية الانضمام.' : 'The challenge is closed or you are no longer eligible to join.')
    } finally { setBusyId('') }
  }

  const formatDate = (value: string) => new Intl.DateTimeFormat(ar ? 'ar-EG' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))

  return (
    <div className="mx-auto max-w-4xl space-y-6">\n      <Link href="/community" className="inline-flex min-h-10 items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4 rtl:rotate-180"/>{ar ? "الشلة" : "Community"}</Link>
      <PageHeader
        title={ar ? 'الفرق والتحديات' : 'Teams & challenges'}
        description={ar ? 'أنشئ فريقًا داخل مجتمعك، وانضم إلى تحديات المذاكرة المشتركة.' : 'Create a team within your study community and join shared study challenges.'}
        actions={<Button variant="outline" size="sm" onClick={() => void load(true)} disabled={loading}><RefreshCw className={loading ? 'size-4 animate-spin' : 'size-4'}/>{ar ? 'تحديث' : 'Refresh'}</Button>}
      />
      {error ? <ErrorState title={error} action={<Button variant="outline" onClick={() => void load(true)}>{ar ? 'إعادة المحاولة' : 'Retry'}</Button>}/> : null}
      {success ? <p role="status" className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3 text-sm text-emerald-600">{success}</p> : null}

      <Card variant="panel" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2"><Users className="size-5 text-primary"/><div><h2 className="font-semibold">{ar ? 'فرق مجتمعك' : 'Your community teams'}</h2><p className="text-xs text-muted-foreground">{ar ? 'الفرق لا تظهر إلا للأعضاء المعتمدين في المجتمع المشترك.' : 'Teams are discoverable only to approved members of a shared study community.'}</p></div></div>
          <Button size="sm" onClick={() => setTeamFormOpen(value => !value)}><Plus className="size-4"/>{ar ? 'إنشاء فريق' : 'Create team'}</Button>
        </div>
        {teamFormOpen ? <form onSubmit={createTeam} className="grid gap-3 rounded-xl border border-border p-3 sm:grid-cols-2">
          <div className="grid gap-1.5"><Label htmlFor="team-name">{ar ? 'اسم الفريق' : 'Team name'}</Label><Input id="team-name" value={teamName} onChange={event => setTeamName(event.target.value)} minLength={2} maxLength={60} required/></div>
          <div className="grid gap-1.5"><Label htmlFor="team-description">{ar ? 'الوصف' : 'Description'}</Label><Input id="team-description" value={teamDescription} onChange={event => setTeamDescription(event.target.value)} maxLength={600}/></div>
          <div className="flex gap-2 sm:col-span-2"><Button type="submit" disabled={saving}>{saving ? (ar ? 'جاري الإنشاء…' : 'Creating…') : (ar ? 'حفظ الفريق' : 'Create team')}</Button><Button type="button" variant="ghost" onClick={() => setTeamFormOpen(false)}>{ar ? 'إلغاء' : 'Cancel'}</Button></div>
        </form> : null}
        {loading ? <LoadingState label={ar ? 'جاري تحميل الفرق…' : 'Loading teams…'}/> : teams.length ? <div className="grid gap-3 md:grid-cols-2">
          {teams.map(team => <article key={team.id} className="rounded-xl border border-border p-4">
            <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="truncate font-semibold">{team.name}</h3><p className="mt-1 text-sm text-muted-foreground">{team.description || (ar ? 'فريق مذاكرة' : 'Study team')}</p></div><span className="rounded-full bg-secondary px-2.5 py-1 text-xs">{team.member_count} {ar ? 'أعضاء' : 'members'}</span></div>
            <div className="mt-3 flex items-center justify-between gap-2">{team.joined ? <span className="inline-flex items-center gap-1.5 text-xs text-emerald-600"><ShieldCheck className="size-3.5"/>{ar ? 'عضو' : 'Member'}</span> : <Button size="sm" variant="outline" onClick={() => void joinTeam(team.id)} disabled={busyId === team.id}><UserPlus className="size-4"/>{busyId === team.id ? (ar ? 'جاري الانضمام…' : 'Joining…') : (ar ? 'انضم للفريق' : 'Join team')}</Button>}</div>
          </article>)}
        </div> : <EmptyState icon={<Users/>} title={ar ? 'لا توجد فرق متاحة بعد' : 'No teams available yet'} description={ar ? 'أنشئ أول فريق أو ادعُ زملاءك المعتمدين للانضمام من مجتمعهم.' : 'Create the first team or invite approved classmates to join from their shared community.'}/>}
      </Card>

      <Card variant="panel" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2"><Swords className="size-5 text-primary"/><div><h2 className="font-semibold">{ar ? 'تحديات المذاكرة' : 'Study challenges'}</h2><p className="text-xs text-muted-foreground">{ar ? 'الانضمام والتقدم محفوظان. النقاط والمكافآت متوقفة حتى اعتماد قواعدها.' : 'Participation is persisted. Points and rewards remain off until their rules are approved.'}</p></div></div>
          <Button size="sm" onClick={() => setChallengeFormOpen(value => !value)}><Plus className="size-4"/>{ar ? 'إنشاء تحدٍ' : 'Create challenge'}</Button>
        </div>
        {challengeFormOpen ? <form onSubmit={createChallenge} className="grid gap-3 rounded-xl border border-border p-3 sm:grid-cols-2">
          <div className="grid gap-1.5 sm:col-span-2"><Label htmlFor="challenge-title">{ar ? 'عنوان التحدي' : 'Challenge title'}</Label><Input id="challenge-title" value={challengeTitle} onChange={event => setChallengeTitle(event.target.value)} minLength={2} maxLength={100} required/></div>
          <div className="grid gap-1.5 sm:col-span-2"><Label htmlFor="challenge-description">{ar ? 'الوصف' : 'Description'}</Label><Textarea id="challenge-description" value={challengeDescription} onChange={event => setChallengeDescription(event.target.value)} maxLength={1000} rows={2}/></div>
          <div className="grid gap-1.5"><Label htmlFor="challenge-team">{ar ? 'الفريق (اختياري)' : 'Team (optional)'}</Label><select id="challenge-team" value={challengeTeamId} onChange={event => setChallengeTeamId(event.target.value)} className="h-11 rounded-xl border border-input bg-background px-3 text-sm"><option value="">{ar ? 'تحدٍ شخصي' : 'Personal challenge'}</option>{creatableTeams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}</select></div>
          <div className="grid gap-1.5"><Label htmlFor="challenge-metric">{ar ? 'نوع الهدف' : 'Goal type'}</Label><select id="challenge-metric" value={challengeMetric} onChange={event => { setChallengeMetric(event.target.value as 'sessions' | 'shared_study_minutes'); setChallengeTarget('') }} className="h-11 rounded-xl border border-input bg-background px-3 text-sm"><option value="shared_study_minutes">{ar ? 'دقائق المذاكرة المشتركة' : 'Shared study minutes'}</option><option value="sessions">{ar ? 'جلسات مكتملة' : 'Completed sessions'}</option></select></div>
          <div className="grid gap-1.5"><Label htmlFor="challenge-target">{challengeMetric === 'sessions' ? (ar ? 'عدد الجلسات المستهدف' : 'Target sessions') : (ar ? 'الدقائق المستهدفة' : 'Target minutes')}</Label><Input id="challenge-target" type="number" min={1} max={challengeMetric === 'sessions' ? 10000 : 100000} step={1} inputMode="numeric" value={challengeTarget} onChange={event => setChallengeTarget(event.target.value)} required/></div>
          <div className="grid gap-1.5"><Label htmlFor="challenge-start">{ar ? 'يبدأ' : 'Starts'}</Label><Input id="challenge-start" type="datetime-local" value={startsAt} onChange={event => setStartsAt(event.target.value)} required/></div>
          <div className="grid gap-1.5"><Label htmlFor="challenge-end">{ar ? 'ينتهي' : 'Ends'}</Label><Input id="challenge-end" type="datetime-local" value={endsAt} onChange={event => setEndsAt(event.target.value)} required/></div>
          <div className="flex gap-2 sm:col-span-2"><Button type="submit" disabled={saving}>{saving ? (ar ? 'جاري الإنشاء…' : 'Creating…') : (ar ? 'إنشاء التحدي' : 'Create challenge')}</Button><Button type="button" variant="ghost" onClick={() => setChallengeFormOpen(false)}>{ar ? 'إلغاء' : 'Cancel'}</Button></div>
        </form> : null}
        {loading ? <LoadingState label={ar ? 'جاري تحميل التحديات…' : 'Loading challenges…'}/> : challenges.length ? <div className="space-y-3">
          {challenges.map(challenge => {
            const team = challenge.team_id ? teamById.get(challenge.team_id) : null
            const canJoin = Boolean(challenge.team_id && team?.joined && challenge.status !== 'completed' && challenge.status !== 'canceled' && !joinedChallengeIds.includes(challenge.id))
            const joined = joinedChallengeIds.includes(challenge.id) || challenge.created_by === userId
            const metric = challenge.goal_config.metric === 'sessions' ? 'sessions' : 'shared_study_minutes'
            const target = Number(metric === 'sessions' ? challenge.goal_config.target_count ?? 0 : challenge.goal_config.target_minutes ?? 0)
            const myParticipation = challengeProgress[challenge.id]
            const current = metric === 'sessions'
              ? Number(myParticipation?.progress.sessions_completed ?? 0)
              : Math.floor(Number(myParticipation?.progress.seconds_completed ?? 0) / 60)
            const percent = target > 0 ? Math.min(100, Math.floor((current / target) * 100)) : 0
            const unit = metric === 'sessions' ? (ar ? 'جلسات' : 'sessions') : (ar ? 'دقيقة' : 'min')
            return <article key={challenge.id} className="rounded-xl border border-border p-4">
              <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h3 className="font-semibold" dir="auto">{challenge.title}</h3><p className="mt-1 text-sm text-muted-foreground" dir="auto">{challenge.description || (ar ? 'تحدٍ للمذاكرة المشتركة' : 'A shared study challenge')}</p><p className="mt-2 text-xs text-muted-foreground">{team?.name ?? (ar ? 'شخصي' : 'Personal')} · {challenge.status}</p></div>{joined ? <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs text-primary">{ar ? 'مشترك' : 'Joined'}</span> : canJoin ? <Button size="sm" variant="outline" onClick={() => void joinChallenge(challenge.id)} disabled={busyId === challenge.id}>{busyId === challenge.id ? (ar ? 'جاري الانضمام…' : 'Joining…') : (ar ? 'انضم للتحدي' : 'Join challenge')}</Button> : null}</div>
              {joined && target > 0 ? <div className="mt-3 space-y-1.5"><div className="flex items-center justify-between gap-2 text-xs"><span className="text-muted-foreground">{ar ? 'تقدمك' : 'Your progress'}</span><span className="font-medium">{current}/{target} {unit}{myParticipation?.completed_at ? (ar ? ' · مكتمل' : ' · Completed') : ''}</span></div><div role="progressbar" aria-label={ar ? 'تقدم التحدي' : 'Challenge progress'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-2 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${percent}%` }}/></div></div> : null}
              <div className="mt-3 flex flex-wrap gap-3 text-xs text-muted-foreground"><span className="inline-flex items-center gap-1.5"><CalendarClock className="size-3.5"/>{formatDate(challenge.starts_at)} – {formatDate(challenge.ends_at)}</span><span>{ar ? 'التقدم يعتمد على حضور الجلسات المشتركة الموثق. لا توجد نقاط أو مكافآت مفعّلة.' : 'Progress uses verified shared-session attendance. No points or rewards are enabled.'}</span></div>
            </article>
          })}
        </div> : <EmptyState icon={<Swords/>} title={ar ? 'لا توجد تحديات بعد' : 'No challenges yet'} description={ar ? 'أنشئ تحديًا شخصيًا أو لفريقك وابدأوا المذاكرة معًا.' : 'Create a personal or team challenge and study together.'}/>}
      </Card>
    </div>
  )
}
