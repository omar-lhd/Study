'use client'

import Link from 'next/link'
import { toast } from 'sonner'
import { useCallback, useEffect } from 'react'
import { ArrowLeft, Check, Clock3, Pause, Play, RotateCcw, Target, XCircle } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Textarea } from '@/components/ui/field'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states'
import { usePreferences } from '@/components/providers/preferences-provider'
import { elapsedMs, formatClock, goalProgress, progressRatio, remainingMs } from '@/lib/sessions/logic'
import { sessionsStore } from './use-sessions'
import { PrayerTimesPanel } from './prayer-times-panel'
import { useNow, useSessionFormatters, useSessions } from './use-sessions'

export function SoloSessionRoom({ id }: { id: string }) {
  const { locale } = usePreferences()
  const ar = locale === 'ar'
  const snapshot = useSessions()
  const now = useNow(1000, snapshot.sessions.some(session => session.id === id && session.status === 'active'))
  const format = useSessionFormatters()
  const session = snapshot.sessions.find(item => item.id === id)
  const handlePrayerReached = useCallback((prayer: 'Fajr' | 'Dhuhr' | 'Asr' | 'Maghrib' | 'Isha') => {
    if (session?.status !== 'active') return
    sessionsStore.pause(id)
    toast.info(ar ? `تم إيقاف الجلسة عند صلاة ${({ Fajr: 'الفجر', Dhuhr: 'الظهر', Asr: 'العصر', Maghrib: 'المغرب', Isha: 'العشاء' }[prayer])}` : `Session paused for ${prayer}`)
  }, [id, session?.status, ar])

  useEffect(() => {
    if (!session || session.status !== 'active' || remainingMs(session, now) > 0) return
    const timer = window.setTimeout(() => sessionsStore.reconcile(id), 0)
    return () => window.clearTimeout(timer)
  }, [id, now, session])

  if (snapshot.status === 'loading') return <LoadingState label={ar ? 'جاري تحميل جلسة المذاكرة' : 'Loading study session'} />
  if (snapshot.status === 'error') return <ErrorState title={ar ? 'تعذر تحميل جلساتك المحفوظة' : 'Could not load saved sessions'} />
  if (!session) return <EmptyState title={ar ? 'الجلسة غير موجودة على هذا الجهاز' : 'This personal session is not available on this device'} action={<Link href="/study" className={buttonVariants({ variant: "outline" })}>{ar ? 'العودة للجلسات' : 'Back to sessions'}</Link>} />

  const progress = goalProgress(session)
  const elapsed = elapsedMs(session, now)
  const remaining = remainingMs(session, now)
  const ratio = progressRatio(session, now)
  const closed = session.status === 'completed' || session.status === 'canceled'

  return <div className="mx-auto max-w-3xl space-y-5">
    <div className="flex items-center justify-between gap-3">
      <Link href="/study" className={buttonVariants({ variant: "ghost", size: "sm" })}><ArrowLeft className="rtl:rotate-180" />{ar ? 'كل الجلسات' : 'All sessions'}</Link>
      <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">{ar ? 'جلسة شخصية · على هذا الجهاز' : 'Personal session · This device'}</span>
    </div>

    <Card className="space-y-5">
      <header className="space-y-2 text-center">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{ar ? statusLabel(session.status, true) : statusLabel(session.status, false)}</p>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl" dir="auto">{session.title}</h1>
        {session.subject ? <p className="text-sm text-muted-foreground" dir="auto">{session.subject}</p> : null}
        {session.description ? <p className="mx-auto max-w-prose text-sm text-muted-foreground" dir="auto">{session.description}</p> : null}
      </header>

      <div className="mx-auto grid size-56 place-items-center rounded-full border-[10px] border-primary/15 sm:size-64" style={{ background: `conic-gradient(var(--color-primary) ${ratio * 100}%, transparent 0)` }}>
        <div className="grid size-44 place-items-center rounded-full bg-card text-center sm:size-52">
          <div><p className="font-mono text-4xl font-semibold tabular-nums" dir="ltr">{formatClock(closed ? elapsed : session.status === 'scheduled' ? 0 : remaining)}</p><p className="mt-2 text-xs text-muted-foreground">{ar ? (session.status === 'active' ? 'الوقت المتبقي' : 'مدة المذاكرة') : (session.status === 'active' ? 'Time remaining' : 'Study duration')}</p></div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 text-center">
        <div className="rounded-xl bg-secondary/60 p-3"><p className="text-xl font-semibold tabular-nums">{formatClock(elapsed)}</p><p className="text-xs text-muted-foreground">{ar ? 'وقت المذاكرة' : 'Studied'}</p></div>
        <div className="rounded-xl bg-secondary/60 p-3"><p className="text-xl font-semibold tabular-nums">{format.minutesLabel(session.durationMinutes)}</p><p className="text-xs text-muted-foreground">{ar ? 'المدة المخططة' : 'Planned duration'}</p></div>
      </div>

      {!closed ? <div className="flex flex-wrap justify-center gap-2">
        {session.status === 'scheduled' ? <Button onClick={() => sessionsStore.start(id)}><Play />{ar ? 'ابدأ الجلسة' : 'Start session'}</Button> : null}
        {session.status === 'active' ? <Button variant="outline" onClick={() => sessionsStore.pause(id)}><Pause />{ar ? 'إيقاف مؤقت' : 'Pause'}</Button> : null}
        {session.status === 'paused' ? <Button onClick={() => sessionsStore.resume(id)}><RotateCcw />{ar ? 'استئناف' : 'Resume'}</Button> : null}
        {session.status === 'active' || session.status === 'paused' ? <Button variant="outline" onClick={() => sessionsStore.end(id)}><Check />{ar ? 'إنهاء الجلسة' : 'Finish session'}</Button> : null}
        {session.status === 'scheduled' ? <Button variant="ghost" className="text-danger" onClick={() => sessionsStore.cancel(id)}><XCircle />{ar ? 'إلغاء الجلسة' : 'Cancel session'}</Button> : null}
      </div> : <div className="rounded-xl bg-primary/10 p-4 text-center"><p className="font-semibold">{ar ? (session.status === 'canceled' ? 'تم إلغاء الجلسة' : 'اكتملت جلسة المذاكرة') : (session.status === 'canceled' ? 'Session canceled' : 'Study session completed')}</p><p className="mt-1 text-sm text-muted-foreground">{ar ? `ذاكرت ${formatClock(elapsed)}` : `You studied for ${formatClock(elapsed)}`}</p></div>}
    </Card>

    <PrayerTimesPanel onPrayerReached={handlePrayerReached} />

    {session.goals.length ? <Card className="space-y-3">
      <div className="flex items-center justify-between gap-3"><h2 className="flex items-center gap-2 font-semibold"><Target className="size-4 text-primary" />{ar ? 'أهداف الجلسة' : 'Session goals'}</h2><span className="text-xs text-muted-foreground tabular-nums">{progress.done}/{progress.total}</span></div>
      <ul className="space-y-2">{session.goals.map(goal => <li key={goal.id}><button type="button" disabled={closed} onClick={() => sessionsStore.toggleGoal(id, goal.id)} className="flex w-full items-center gap-3 rounded-lg border border-border p-3 text-start disabled:opacity-70"><span className={`grid size-6 shrink-0 place-items-center rounded-full border ${goal.done ? 'border-primary bg-primary text-primary-foreground' : 'border-border-strong'}`}>{goal.done ? <Check className="size-4" /> : null}</span><span className={goal.done ? 'text-sm text-muted-foreground line-through' : 'text-sm'}>{goal.text}</span></button></li>)}</ul>
    </Card> : null}

    <Card className="space-y-3">
      <h2 className="flex items-center gap-2 font-semibold"><Clock3 className="size-4 text-primary" />{ar ? 'ملاحظات الجلسة' : 'Session notes'}</h2>
      <Textarea key={session.id} defaultValue={session.notes} readOnly={closed} placeholder={ar ? 'اكتب ملاحظاتك هنا...' : 'Write your notes here...'} onBlur={event => { if (!closed) sessionsStore.setNotes(id, event.currentTarget.value) }} className="min-h-36" />
      <p className="text-xs text-muted-foreground">{ar ? 'تُحفظ الملاحظات تلقائيًا على هذا الجهاز عند مغادرة الحقل.' : 'Notes are saved on this device when you leave the field.'}</p>
    </Card>

    {session.startedAt ? <p className="text-center text-xs text-muted-foreground">{ar ? 'بدأت' : 'Started'} · {format.dateTime(session.startedAt)}{session.endedAt ? ` · ${ar ? 'انتهت' : 'Ended'} ${format.dateTime(session.endedAt)}` : ''}</p> : null}
  </div>
}

function statusLabel(status: string, ar: boolean) {
  const labels: Record<string, [string, string]> = {
    scheduled: ['مجدولة', 'Scheduled'],
    active: ['نشطة', 'Active'],
    paused: ['متوقفة مؤقتًا', 'Paused'],
    completed: ['مكتملة', 'Completed'],
    canceled: ['ملغاة', 'Canceled'],
  }
  return labels[status]?.[ar ? 0 : 1] ?? status
}
