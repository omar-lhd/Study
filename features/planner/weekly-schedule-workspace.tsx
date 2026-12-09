'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { CalendarClock, ChevronLeft, ChevronRight, CirclePlus, LoaderCircle, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input, Label, Select, Textarea } from '@/components/ui/field'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states'
import { usePreferences } from '@/components/providers/preferences-provider'
import { APP_TIME_ZONE } from '@/config/app'
import { createPlannerItem, loadPlanner, type AcademicSubject, type PlannerItem } from '@/lib/planner/service'
import type { PlannerItemType } from '@/lib/planner/validation'

function zonedDateKey(value: Date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(value)
}

function dateFromKey(key: string) {
  const [year = 1970, month = 1, day = 1] = key.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day, 12))
}

function shiftDateKey(key: string, amount: number) {
  const date = dateFromKey(key)
  date.setUTCDate(date.getUTCDate() + amount)
  return date.toISOString().slice(0, 10)
}

function startOfWeekKey(date: Date) {
  const key = zonedDateKey(date)
  const weekday = dateFromKey(key).getUTCDay()
  return shiftDateKey(key, -((weekday + 1) % 7))
}

export function WeeklyScheduleWorkspace() {
  const { locale } = usePreferences()
  const ar = locale === 'ar'
  const [items, setItems] = useState<PlannerItem[]>([])
  const [subjects, setSubjects] = useState<AcademicSubject[]>([])
  const [weekStart, setWeekStart] = useState(() => startOfWeekKey(new Date()))
  const [selectedDay, setSelectedDay] = useState(() => zonedDateKey(new Date()))
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')

  async function refresh() {
    try {
      const result = await loadPlanner()
      setItems(result.items)
      setSubjects(result.subjects)
      setState('ready')
    } catch {
      setState('error')
      toast.error(ar ? 'تعذر تحميل جدولك الدراسي.' : 'Could not load your study schedule.')
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0)
    return () => window.clearTimeout(timer)
  }, [])

  const days = useMemo(
    () => Array.from({ length: 7 }, (_, index) => shiftDateKey(weekStart, index)),
    [weekStart],
  )
  const itemsByDay = useMemo(() => {
    const grouped = new Map<string, PlannerItem[]>()
    for (const item of items) {
      if (!item.due_at) continue
      const key = zonedDateKey(new Date(item.due_at))
      grouped.set(key, [...(grouped.get(key) ?? []), item])
    }
    for (const rows of grouped.values()) {
      rows.sort((a, b) => Date.parse(a.due_at ?? '') - Date.parse(b.due_at ?? ''))
    }
    return grouped
  }, [items])
  const selectedItems = itemsByDay.get(selectedDay) ?? []
  const weekLabel = new Intl.DateTimeFormat(ar ? 'ar-EG' : 'en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(dateFromKey(weekStart))
  const weekEndLabel = new Intl.DateTimeFormat(ar ? 'ar-EG' : 'en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dateFromKey(shiftDateKey(weekStart, 6)))
  const today = zonedDateKey(new Date())

  if (state === 'loading') return <LoadingState label={ar ? 'جاري تحميل جدولك' : 'Loading your schedule'} />
  if (state === 'error') return <ErrorState title={ar ? 'تعذر تحميل الجدول' : 'Could not load schedule'} action={<Button variant="outline" onClick={() => void refresh()}>{ar ? 'حاول تاني' : 'Try again'}</Button>} />

  return <div className="space-y-5">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{ar ? 'جدولي الدراسي' : 'Study schedule'}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{ar ? 'نظّم مواعيدك الدراسية وتابع أسبوعك يومًا بيوم.' : 'Organise your academic commitments and plan the week day by day.'}</p>
      </div>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => { const key = zonedDateKey(new Date()); setWeekStart(startOfWeekKey(new Date())); setSelectedDay(key) }}>{ar ? 'هذا الأسبوع' : 'This week'}</Button>
        <ScheduleItemDialog ar={ar} subjects={subjects} selectedDay={selectedDay} onSaved={() => void refresh()} />
      </div>
    </header>

    <Card className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" aria-label={ar ? 'الأسبوع السابق' : 'Previous week'} onClick={() => { const next = shiftDateKey(weekStart, -7); setWeekStart(next); setSelectedDay(next) }}><ChevronLeft className="rtl:rotate-180" /></Button>
          <h2 className="min-w-36 text-center font-semibold">{weekLabel} – {weekEndLabel}</h2>
          <Button size="sm" variant="ghost" aria-label={ar ? 'الأسبوع التالي' : 'Next week'} onClick={() => { const next = shiftDateKey(weekStart, 7); setWeekStart(next); setSelectedDay(next) }}><ChevronRight className="rtl:rotate-180" /></Button>
        </div>
        <span className="text-xs text-muted-foreground">{items.filter(item => item.due_at).length} {ar ? 'موعد مسجل' : 'scheduled items'}</span>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {days.map(key => {
          const date = dateFromKey(key)
          const rows = itemsByDay.get(key) ?? []
          const selected = selectedDay === key
          return <button key={key} type="button" aria-pressed={selected} onClick={() => setSelectedDay(key)} className={`min-h-24 rounded-xl border p-3 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${selected ? 'border-primary bg-primary/10' : 'border-border hover:bg-secondary/50'}`}>
            <span className="flex items-center justify-between gap-1">
              <span className="text-xs text-muted-foreground">{new Intl.DateTimeFormat(ar ? 'ar-EG' : 'en-US', { weekday: 'short', timeZone: 'UTC' }).format(date)}</span>
              <span className={`grid size-7 place-items-center rounded-full text-sm font-semibold tabular-nums ${key === today ? 'bg-primary text-primary-foreground' : ''}`}>{new Intl.NumberFormat(ar ? 'ar-EG' : 'en-US').format(date.getUTCDate())}</span>
            </span>
            <span className="mt-2 block text-xs text-muted-foreground">{rows.length ? (ar ? `${rows.length} مواعيد` : `${rows.length} items`) : (ar ? 'لا توجد مواعيد' : 'No items')}</span>
            <span className="mt-2 flex gap-1">{rows.slice(0, 4).map(row => <span key={row.id} className="size-1.5 rounded-full" style={{ backgroundColor: row.subject?.color ?? 'var(--color-primary)' }} />)}</span>
          </button>
        })}
      </div>
    </Card>

    <section className="space-y-3" aria-labelledby="schedule-day">
      <div className="flex items-center justify-between gap-3">
        <h2 id="schedule-day" className="text-lg font-semibold">{new Intl.DateTimeFormat(ar ? 'ar-EG' : 'en-US', { dateStyle: 'full', timeZone: 'UTC' }).format(dateFromKey(selectedDay))}</h2>
        <ScheduleItemDialog ar={ar} subjects={subjects} selectedDay={selectedDay} onSaved={() => void refresh()} />
      </div>
      <Card padding="none" className="overflow-hidden">
        {selectedItems.length ? <ul className="divide-y divide-border">{selectedItems.map(item => <li key={item.id} className="flex items-start gap-3 px-4 py-3">
          <span className="mt-2 size-2 shrink-0 rounded-full" style={{ backgroundColor: item.subject?.color ?? 'var(--color-primary)' }} />
          <div className="min-w-0 flex-1">
            <p className="font-medium">{item.title}</p>
            <p className="text-sm text-muted-foreground">{item.subject?.title ?? (ar ? 'بدون مادة' : 'No subject')} · {ar ? ({ lesson: 'درس', task: 'مهمة', homework: 'واجب', exam: 'امتحان' }[item.item_type]) : item.item_type}</p>
            {item.details ? <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{item.details}</p> : null}
          </div>
          <time className="shrink-0 text-xs text-muted-foreground" dateTime={item.due_at ?? undefined}>{item.due_at ? new Intl.DateTimeFormat(ar ? 'ar-EG' : 'en-US', { hour: '2-digit', minute: '2-digit', timeZone: APP_TIME_ZONE }).format(new Date(item.due_at)) : ''}</time>
        </li>)}</ul> : <EmptyState icon={<CalendarClock />} title={ar ? 'اليوم ده فاضي' : 'No items scheduled'} description={ar ? 'أضف درسًا أو مهمة أو امتحانًا عشان يظهر في جدولك.' : 'Add a lesson, task or exam to see it in your schedule.'} action={<ScheduleItemDialog ar={ar} subjects={subjects} selectedDay={selectedDay} onSaved={() => void refresh()} />} />}
      </Card>
    </section>
  </div>
}

function ScheduleItemDialog({ ar, subjects, selectedDay, onSaved }: { ar: boolean; subjects: AcademicSubject[]; selectedDay: string; onSaved: () => void }) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setPending(true)
    try {
      await createPlannerItem({
        title: String(form.get('title') ?? ''),
        itemType: String(form.get('type') ?? 'lesson') as PlannerItemType,
        subjectId: String(form.get('subject') ?? '') || null,
        dueAt: String(form.get('due') ?? '') || null,
        details: String(form.get('details') ?? ''),
      })
      setOpen(false)
      toast.success(ar ? 'تمت إضافة الموعد.' : 'Schedule item added.')
      onSaved()
    } catch {
      toast.error(ar ? 'راجع البيانات وحاول مرة أخرى.' : 'Check the details and try again.')
    } finally {
      setPending(false)
    }
  }

  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild><Button size="sm" variant="outline"><Plus />{ar ? 'إضافة موعد' : 'Add item'}</Button></DialogTrigger>
    <DialogContent>
      <DialogTitle>{ar ? 'إضافة موعد دراسي' : 'Add a schedule item'}</DialogTitle>
      <DialogDescription>{ar ? 'سيظهر الموعد في جدولك الخاص.' : 'This item will appear in your private schedule.'}</DialogDescription>
      <form onSubmit={submit} className="mt-5 space-y-4">
        <div><Label htmlFor="schedule-title">{ar ? 'العنوان' : 'Title'}</Label><Input id="schedule-title" name="title" required maxLength={180} /></div>
        <div><Label htmlFor="schedule-type">{ar ? 'النوع' : 'Type'}</Label><Select id="schedule-type" name="type" defaultValue="lesson"><option value="lesson">{ar ? 'درس' : 'Lesson'}</option><option value="task">{ar ? 'مهمة' : 'Task'}</option><option value="homework">{ar ? 'واجب' : 'Homework'}</option><option value="exam">{ar ? 'امتحان' : 'Exam'}</option></Select></div>
        <div><Label htmlFor="schedule-subject">{ar ? 'المادة' : 'Subject'}</Label><Select id="schedule-subject" name="subject"><option value="">{ar ? 'بدون مادة' : 'No subject'}</option>{subjects.map(subject => <option key={subject.id} value={subject.id}>{subject.title}</option>)}</Select></div>
        <div><Label htmlFor="schedule-due">{ar ? 'التاريخ والوقت' : 'Date and time'}</Label><Input id="schedule-due" name="due" type="datetime-local" required defaultValue={`${selectedDay}T09:00`} /></div>
        <div><Label htmlFor="schedule-details">{ar ? 'التفاصيل' : 'Details'}</Label><Textarea id="schedule-details" name="details" maxLength={5000} /></div>
        <Button type="submit" disabled={pending}>{pending ? <LoaderCircle className="animate-spin" /> : <CirclePlus />}{ar ? 'حفظ الموعد' : 'Save item'}</Button>
      </form>
    </DialogContent>
  </Dialog>
}