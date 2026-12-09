'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Activity, ArrowUpRight, BookOpen, CalendarDays, CheckCircle2, Clock3, GraduationCap, ListChecks, Target, Timer, Users, type LucideIcon } from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState, LoadingState } from '@/components/ui/states'
import { usePreferences } from '@/components/providers/preferences-provider'
import { cn } from '@/lib/utils'
import { APP_TIME_ZONE } from '@/config/app'
import { loadAcademicGoals, loadPlanner, type AcademicGoal, type PlannerItem, type AcademicSubject } from '@/lib/planner/service'
import { elapsedMs } from '@/lib/sessions/logic'
import { useSessions } from '@/features/study/sessions/use-sessions'
import { listMySharedSessions } from '@/features/study/sessions/use-sessions'

type SharedRow = { id: string; title: string; status: string; starts_at: string | null }

function dayKey(date: Date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: APP_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}

function startOfWeekKey(date: Date) {
  const key = dayKey(date)
  const [year = 1970, month = 1, day = 1] = key.split('-').map(Number)
  const utc = new Date(Date.UTC(year, month - 1, day, 12))
  utc.setUTCDate(utc.getUTCDate() - ((utc.getUTCDay() + 1) % 7))
  return utc.toISOString().slice(0, 10)
}

function formatMinutes(milliseconds: number, ar: boolean) {
  const minutes = Math.round(milliseconds / 60_000)
  if (minutes < 60) return ar ? `${minutes} دقيقة` : `${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return ar ? `${hours} س ${rest} د` : `${hours}h ${rest}m`
}

export function TodayDashboard() {
  const { locale } = usePreferences()
  const ar = locale === 'ar'
  const sessions = useSessions()
  const [items, setItems] = useState<PlannerItem[]>([])
  const [subjects, setSubjects] = useState<AcademicSubject[]>([])
  const [goals, setGoals] = useState<AcademicGoal[]>([])
  const [sharedSessions, setSharedSessions] = useState<SharedRow[]>([])
  const [loading, setLoading] = useState(true)
  const [plannerUnavailable, setPlannerUnavailable] = useState(false)
  const [goalsUnavailable, setGoalsUnavailable] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = window.setTimeout(() => {
      Promise.all([
        loadPlanner().then(result => { setItems(result.items); setSubjects(result.subjects) }).catch(() => setPlannerUnavailable(true)),
        loadAcademicGoals().then(setGoals).catch(() => setGoalsUnavailable(true)),
        listMySharedSessions().then(rows => setSharedSessions(rows as SharedRow[])).catch(() => setSharedSessions([])),
      ]).finally(() => setLoading(false))
    }, 0)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  const today = dayKey(new Date(now))
  const weekStart = startOfWeekKey(new Date(now))
  const upcoming = useMemo(() => items.filter(item => item.due_at && !item.completed_at).sort((a, b) => Date.parse(a.due_at ?? '') - Date.parse(b.due_at ?? '')), [items])
  const openTasks = items.filter(item => (item.item_type === 'task' || item.item_type === 'homework') && !item.completed_at)
  const completedTasks = items.filter(item => (item.item_type === 'task' || item.item_type === 'homework') && item.completed_at)
  const upcomingExams = items.filter(item => item.item_type === 'exam' && !item.completed_at && item.due_at && Date.parse(item.due_at) >= now).sort((a, b) => Date.parse(a.due_at ?? '') - Date.parse(b.due_at ?? ''))
  const todayItems = upcoming.filter(item => item.due_at && dayKey(new Date(item.due_at)) === today)
  const activeGoals = goals.filter(goal => !goal.completed_at)
  const activeShared = sharedSessions.filter(session => session.status === 'active' || session.status === 'paused')
  const activeLocal = sessions.sessions.filter(session => session.status === 'active' || session.status === 'paused')
  const weeklySessions = sessions.sessions.filter(session => session.startedAt !== null && dayKey(new Date(session.startedAt)) >= weekStart)
  const weeklyStudyMs = weeklySessions.reduce((total, session) => total + elapsedMs(session, now), 0)
  const weeklyCompleted = weeklySessions.filter(session => session.status === 'completed').length
  const recentItems = upcoming.slice(0, 5)

  if (loading || sessions.status === 'loading') return <LoadingState label={ar ? 'جاري تجهيز يومك الدراسي' : 'Preparing your study day'} />

  return <div className="space-y-6">
    <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4" aria-label={ar ? 'ملخص يومك' : 'Your study overview'}>
      <Metric icon={GraduationCap} label={ar ? 'المواد' : 'Subjects'} value={subjects.length} href="/planner/subjects" />
      <Metric icon={ListChecks} label={ar ? 'مهام مفتوحة' : 'Open tasks'} value={openTasks.length} href="/planner/tasks" />
      <Metric icon={CalendarDays} label={ar ? 'امتحانات قادمة' : 'Upcoming exams'} value={upcomingExams.length} href="/planner/exams" />
      <Metric icon={Clock3} label={ar ? 'وقت المذاكرة هذا الأسبوع' : 'Study time this week'} value={formatMinutes(weeklyStudyMs, ar)} href="/study" />
    </section>

    <WeeklyStudyChart sessions={weeklySessions} now={now} ar={ar} />

    <section className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(16rem,0.8fr)]">
      <Card className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div><h2 className="font-semibold">{ar ? 'مواعيدك القادمة' : 'Upcoming academic work'}</h2><p className="text-xs text-muted-foreground">{ar ? 'المهام والدروس والامتحانات المسجلة في مخططك.' : 'Tasks, lessons and exams saved in your planner.'}</p></div>
          <Link href="/planner/calendar" className={buttonVariants({ size: "sm", variant: "ghost" })}>{ar ? 'التقويم' : 'Calendar'} <ArrowUpRight className="size-4" /></Link>
        </div>
        {plannerUnavailable ? <EmptyState icon={<Activity />} title={ar ? 'المخطط غير متاح حاليًا' : 'Planner is temporarily unavailable'} description={ar ? 'تعذر تحميل بياناتك الدراسية. جرّب فتح المخطط مرة أخرى.' : 'Your academic data could not be loaded. Open the planner to retry.'} action={<Link href="/planner" className={buttonVariants({ variant: "outline" })}>{ar ? 'فتح المخطط' : 'Open planner'}</Link>} /> : recentItems.length ? <ul className="divide-y divide-border">{recentItems.map(item => <li key={item.id} className="flex items-start gap-3 py-3">
          <span className="mt-2 size-2 shrink-0 rounded-full" style={{ backgroundColor: item.subject?.color ?? 'var(--color-primary)' }} />
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{item.title}</p><p className="text-xs text-muted-foreground">{item.subject?.title ?? (ar ? 'بدون مادة' : 'No subject')} · {itemTypeLabel(item.item_type, ar)}</p></div>
          <time className="shrink-0 text-xs text-muted-foreground" dateTime={item.due_at ?? undefined}>{item.due_at ? new Intl.DateTimeFormat(ar ? 'ar-EG' : 'en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: APP_TIME_ZONE }).format(new Date(item.due_at)) : ''}</time>
        </li>)}</ul> : <EmptyState icon={<CheckCircle2 />} title={ar ? 'مفيش مواعيد قادمة' : 'Nothing coming up'} description={ar ? 'أضف مهمة أو درس أو امتحان عشان تتابعه هنا.' : 'Add a task, lesson or exam to track it here.'} action={<Link href="/planner/tasks" className={buttonVariants({ variant: "outline" })}>{ar ? 'إضافة مهمة' : 'Add a task'}</Link>} />}
        {todayItems.length > 0 ? <p className="rounded-lg bg-primary/10 px-3 py-2 text-xs text-primary">{ar ? `عندك ${todayItems.length} مواعيد مستحقة اليوم.` : `You have ${todayItems.length} items due today.`}</p> : null}
      </Card>

      <div className="space-y-4">
        <Card variant="panel" className="space-y-3">
          <div className="flex items-center gap-2"><IconTile icon={Target} size="sm" /><h2 className="font-semibold">{ar ? 'أهدافك الدراسية' : 'Study goals'}</h2></div>
          {goalsUnavailable ? <p className="text-sm text-muted-foreground">{ar ? 'تعذر تحميل الأهداف.' : 'Goals could not be loaded.'}</p> : <><p className="text-3xl font-semibold tabular-nums">{activeGoals.length}</p><p className="text-xs text-muted-foreground">{ar ? 'أهداف قيد التنفيذ' : 'Goals in progress'}</p></>}
          <Link href="/planner/goals" className={cn(buttonVariants({ size: "sm", variant: "outline" }), "w-full")}>{ar ? 'عرض الأهداف' : 'View goals'}</Link>
        </Card>
        <Card variant="panel" className="space-y-3">
          <div className="flex items-center gap-2"><IconTile icon={Users} size="sm" /><h2 className="font-semibold">{ar ? 'جلسات المذاكرة' : 'Study sessions'}</h2></div>
          <div className="flex items-end justify-between"><div><p className="text-3xl font-semibold tabular-nums">{activeLocal.length + activeShared.length}</p><p className="text-xs text-muted-foreground">{ar ? 'جلسات نشطة الآن' : 'Active now'}</p></div><div className="text-end"><p className="text-xl font-semibold tabular-nums">{weeklyCompleted}</p><p className="text-xs text-muted-foreground">{ar ? 'مكتملة هذا الأسبوع' : 'Completed this week'}</p></div></div>
          <Link href="/study" className={cn(buttonVariants({ size: "sm", variant: "outline" }), "w-full")}>{ar ? 'فتح الجلسات' : 'Open sessions'}</Link>
        </Card>
      </div>
    </section>

    <section className="grid gap-3 sm:grid-cols-3">
      <MiniMetric icon={CheckCircle2} label={ar ? 'مهام مكتملة' : 'Completed tasks'} value={completedTasks.length} />
      <MiniMetric icon={BookOpen} label={ar ? 'عناصر دراسية اليوم' : 'Items due today'} value={todayItems.length} />
      <MiniMetric icon={Timer} label={ar ? 'جلسات هذا الأسبوع' : 'Sessions this week'} value={weeklySessions.length} />
    </section>

    <section className="flex flex-wrap gap-2">
      <Link href="/study" className={buttonVariants()}>{ar ? 'ابدأ جلسة مذاكرة' : 'Start studying'}</Link>
      <Link href="/planner/tasks" className={buttonVariants({ variant: "outline" })}>{ar ? 'أضف مهمة' : 'Add a task'}</Link>
      <Link href="/planner/schedule" className={buttonVariants({ variant: "outline" })}>{ar ? 'جدولي الأسبوعي' : 'Weekly schedule'}</Link>
    </section>
  </div>
}

function itemTypeLabel(type: PlannerItem['item_type'], ar: boolean) {
  if (!ar) return type === 'homework' ? 'Homework' : type.charAt(0).toUpperCase() + type.slice(1)
  return ({ lesson: 'درس', task: 'مهمة', homework: 'واجب', exam: 'امتحان' })[type]
}

function IconTile({ icon: Icon, size = 'md' }: { icon: LucideIcon; size?: 'sm' | 'md' }) {
  return (
    <span className={cn(
      'nafas-icon-tile relative grid shrink-0 place-items-center rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/15 via-primary/5 to-brand-secondary/10 text-primary shadow-sm',
      size === 'sm' ? 'size-9 rounded-xl' : 'size-10',
    )}>
      <Icon className={size === 'sm' ? 'size-4' : 'size-[1.15rem]'} strokeWidth={1.9} aria-hidden="true" />
    </span>
  )
}

function Metric({ icon: Icon, label, value, href }: { icon: LucideIcon; label: string; value: string | number; href: string }) {
  return (
    <Card variant="panel" className="min-w-0 p-3 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-panel sm:p-4">
      <Link href={href} className="group flex min-w-0 items-center gap-2 sm:gap-3">
        <IconTile icon={Icon} size="sm" />
        <span className="min-w-0 flex-1">
          <span className="block break-words text-[.7rem] leading-snug text-muted-foreground sm:text-xs">{label}</span>
          <span className="mt-1 block break-words text-xl font-semibold leading-tight tabular-nums sm:text-2xl">{value}</span>
        </span>
        <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 sm:size-4" />
      </Link>
    </Card>
  )
}

function MiniMetric({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: number }) {
  return (
    <Card variant="panel" className="flex items-center gap-3 transition-colors duration-200 hover:border-primary/25">
      <IconTile icon={Icon} size="sm" />
      <div><p className="text-xl font-semibold tabular-nums">{value}</p><p className="text-xs text-muted-foreground">{label}</p></div>
    </Card>
  )
}


function WeeklyStudyChart({ sessions, now, ar }: { sessions: import('@/lib/sessions/types').StudySession[]; now: number; ar: boolean }) {
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(now)
    date.setHours(12, 0, 0, 0)
    date.setDate(date.getDate() - ((date.getDay() + 1) % 7) + index)
    const key = dayKey(date)
    const rows = sessions.filter(session => session.startedAt && dayKey(new Date(session.startedAt)) === key)
    const seconds = rows.reduce((sum, session) => sum + elapsedMs(session, now) / 1000, 0)
    return { key, label: new Intl.DateTimeFormat(ar ? 'ar-EG' : 'en-US', { weekday: 'short', timeZone: APP_TIME_ZONE }).format(date), seconds }
  })
  const max = Math.max(1, ...days.map(day => day.seconds))
  const todayIndex = (new Date(now).getDay() + 1) % 7
  const today = days[todayIndex]?.seconds ?? 0
  const yesterday = days[(todayIndex + 6) % 7]?.seconds ?? 0
  const delta = yesterday > 0 ? Math.round((today - yesterday) / yesterday * 100) : null
  const total = days.reduce((sum, day) => sum + day.seconds, 0)
  const format = (seconds: number) => formatMinutes(seconds * 1000, ar)
  return (
    <Link href="/xp#progress-analytics" className="group block">
      <Card variant="panel" className="space-y-4 overflow-hidden transition-all duration-300 hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-panel">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><div className="flex items-center gap-2"><IconTile icon={Activity} size="sm"/><h2 className="font-semibold">{ar ? 'نشاط المذاكرة الأسبوعي' : 'Weekly study activity'}</h2></div><p className="mt-1 text-xs text-muted-foreground">{ar ? 'مدة جلساتك يومًا بيوم' : 'Your study-session time, day by day'}</p></div>
          <div className="text-end"><p className="text-xs text-muted-foreground">{ar ? 'هذا الأسبوع' : 'This week'}</p><p className="text-lg font-bold tabular-nums">{format(total)}</p></div>
        </div>
        <div className="grid grid-cols-7 items-end gap-2">
          {days.map((day, index) => <div key={day.key} className="flex min-w-0 flex-col items-center gap-2">
            <span className="flex h-24 w-full items-end rounded-xl bg-background/40 p-1.5"><span className="w-full rounded-lg bg-gradient-to-t from-indigo-500/50 via-violet-400 to-cyan-300 shadow-[0_0_18px_rgba(139,92,246,.18)] transition-all duration-500 group-hover:brightness-110" style={{ height: `${Math.max(day.seconds > 0 ? 7 : 2, day.seconds / max * 100)}%` }} /></span>
            <span className={`text-[10px] ${index === todayIndex ? 'font-bold text-primary' : 'text-muted-foreground'}`}>{day.label}</span>
          </div>)}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3 text-xs">
          <span className="text-muted-foreground">{ar ? 'اليوم مقارنة بالأمس' : 'Today vs yesterday'}</span>
          <span className={`font-semibold tabular-nums ${delta === null ? 'text-muted-foreground' : delta >= 0 ? 'text-emerald-400' : 'text-amber-400'}`}>{delta === null ? (ar ? 'لا توجد بيانات سابقة' : 'No previous data') : `${delta > 0 ? '+' : ''}${delta}%`}</span>
          <span className="ms-auto inline-flex items-center gap-1 text-primary">{ar ? 'عرض التقدم' : 'View progress'} <ArrowUpRight className="size-3.5"/></span>
        </div>
      </Card>
    </Link>
  )
}