'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, CirclePlus, LoaderCircle, Plus } from 'lucide-react'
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

function dateKey(date: Date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: APP_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}

export function CalendarWorkspace() {
  const { locale } = usePreferences()
  const ar = locale === 'ar'
  const [items, setItems] = useState<PlannerItem[]>([])
  const [subjects, setSubjects] = useState<AcademicSubject[]>([])
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1))
  const [selectedDay, setSelectedDay] = useState(() => dateKey(new Date()))
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')

  async function refresh() {
    try {
      const data = await loadPlanner()
      setItems(data.items)
      setSubjects(data.subjects)
      setState('ready')
    } catch {
      setState('error')
      toast.error(ar ? 'تعذر تحميل التقويم الدراسي.' : 'Could not load your academic calendar.')
    }
  }

  useEffect(() => { const id = window.setTimeout(() => void refresh(), 0); return () => window.clearTimeout(id) }, [])

  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1)
  const days = useMemo(() => Array.from({ length: 42 }, (_, index) => new Date(month.getFullYear(), month.getMonth(), index - firstDay.getDay() + 1)), [month, firstDay])
  const itemsByDay = useMemo(() => {
    const map = new Map<string, PlannerItem[]>()
    for (const item of items) {
      if (!item.due_at) continue
      const key = dateKey(new Date(item.due_at))
      map.set(key, [...(map.get(key) ?? []), item])
    }
    return map
  }, [items])
  const selectedItems = itemsByDay.get(selectedDay) ?? []
  const monthLabel = new Intl.DateTimeFormat(ar ? 'ar-EG' : 'en-US', { month: 'long', year: 'numeric', timeZone: APP_TIME_ZONE }).format(month)
  const weekdayLabels = Array.from({ length: 7 }, (_, index) => new Intl.DateTimeFormat(ar ? 'ar-EG' : 'en-US', { weekday: 'short', timeZone: APP_TIME_ZONE }).format(new Date(2026, 10, 1 + index)))
  const today = dateKey(new Date())

  if (state === 'loading') return <LoadingState label={ar ? 'جاري تحميل التقويم' : 'Loading calendar'} />
  if (state === 'error') return <ErrorState title={ar ? 'تعذر تحميل التقويم' : 'Could not load calendar'} action={<Button variant="outline" onClick={() => void refresh()}>{ar ? 'حاول تاني' : 'Try again'}</Button>} />

  return <div className="space-y-5">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{ar ? 'التقويم الدراسي' : 'Academic calendar'}</h1><p className="mt-1 text-sm text-muted-foreground">{ar ? 'شوف مواعيد الدروس والمهام والامتحانات على مدار الشهر.' : 'See your lessons, tasks and exams across the month.'}</p></div>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => { const now = new Date(); setMonth(new Date(now.getFullYear(), now.getMonth(), 1)); setSelectedDay(dateKey(now)) }}>{ar ? 'اليوم' : 'Today'}</Button>
        <CalendarItemDialog ar={ar} subjects={subjects} selectedDay={selectedDay} onSaved={() => void refresh()} />
      </div>
    </header>
    <Card className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2"><Button size="sm" variant="ghost" aria-label={ar ? 'الشهر السابق' : 'Previous month'} onClick={() => setMonth(value => new Date(value.getFullYear(), value.getMonth() - 1, 1))}><ChevronLeft className="rtl:rotate-180" /></Button><h2 className="min-w-36 text-center text-lg font-semibold capitalize">{monthLabel}</h2><Button size="sm" variant="ghost" aria-label={ar ? 'الشهر التالي' : 'Next month'} onClick={() => setMonth(value => new Date(value.getFullYear(), value.getMonth() + 1, 1))}><ChevronRight className="rtl:rotate-180" /></Button></div>
        <span className="text-xs text-muted-foreground">{ar ? 'المواعيد المسجلة' : 'Scheduled items'} · {items.filter(item => item.due_at).length}</span>
      </div>
      <div className="grid grid-cols-7 gap-1" role="grid" aria-label={ar ? 'أيام الشهر' : 'Calendar days'}>
        {weekdayLabels.map((label, index) => <div key={index} className="py-2 text-center text-xs font-medium text-muted-foreground" role="columnheader">{label}</div>)}
        {days.map((day) => {
          const key = dateKey(day)
          const dayItems = itemsByDay.get(key) ?? []
          const inMonth = day.getMonth() === month.getMonth()
          const selected = key === selectedDay
          return <button key={key} type="button" role="gridcell" aria-selected={selected} aria-label={new Intl.DateTimeFormat(ar ? 'ar-EG' : 'en-US', { dateStyle: 'full', timeZone: APP_TIME_ZONE }).format(day) + (dayItems.length ? `, ${dayItems.length} ${ar ? 'مواعيد' : 'items'}` : '')} onClick={() => setSelectedDay(key)} className={`flex min-h-16 flex-col items-center gap-1 rounded-lg border p-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-20 sm:p-2 ${selected ? 'border-primary bg-primary/10' : 'border-transparent hover:border-border-strong hover:bg-secondary/50'} ${inMonth ? 'text-foreground' : 'text-muted-foreground/45'}`}>
            <span className={`flex size-7 items-center justify-center rounded-full tabular-nums ${key === today ? 'bg-primary text-primary-foreground' : ''}`}>{new Intl.NumberFormat(ar ? 'ar-EG' : 'en-US').format(day.getDate())}</span>
            <span className="flex min-h-2 items-center gap-0.5">{dayItems.slice(0, 3).map((item, index) => <span key={item.id} className="size-1.5 rounded-full" style={{ backgroundColor: item.subject?.color ?? 'var(--color-primary)' }} />)}{dayItems.length > 3 ? <span className="text-[9px] text-muted-foreground">+{dayItems.length - 3}</span> : null}</span>
          </button>
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3 text-xs text-muted-foreground">
        {(['lesson', 'task', 'homework', 'exam'] as const).map(type => <span key={type} className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-primary" />{ar ? ({ lesson: 'درس', task: 'مهمة', homework: 'واجب', exam: 'امتحان' }[type]) : type[0]!.toUpperCase() + type.slice(1)}</span>)}
      </div>
    </Card>
    <section className="space-y-3" aria-labelledby="calendar-day-items">
      <div className="flex items-center justify-between gap-3"><h2 id="calendar-day-items" className="text-lg font-semibold">{new Intl.DateTimeFormat(ar ? 'ar-EG' : 'en-US', { dateStyle: 'full', timeZone: APP_TIME_ZONE }).format(new Date(`${selectedDay}T12:00:00`))}</h2><CalendarItemDialog ar={ar} subjects={subjects} selectedDay={selectedDay} onSaved={() => void refresh()} /></div>
      <Card padding="none" className="overflow-hidden">
        {selectedItems.length ? <ul className="divide-y divide-border">{selectedItems.map(item => <li key={item.id} className="flex items-start gap-3 px-4 py-3"><span className="mt-2 size-2 shrink-0 rounded-full" style={{ backgroundColor: item.subject?.color ?? 'var(--color-primary)' }} /><div className="min-w-0 flex-1"><p className="font-medium">{item.title}</p><p className="text-sm text-muted-foreground">{item.subject?.title ?? (ar ? 'بدون مادة' : 'No subject')} · {ar ? ({ lesson: 'درس', task: 'مهمة', homework: 'واجب', exam: 'امتحان' }[item.item_type]) : item.item_type}</p>{item.details ? <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{item.details}</p> : null}</div><time className="shrink-0 text-xs text-muted-foreground" dateTime={item.due_at ?? undefined}>{item.due_at ? new Intl.DateTimeFormat(ar ? 'ar-EG' : 'en-US', { hour: '2-digit', minute: '2-digit', timeZone: APP_TIME_ZONE }).format(new Date(item.due_at)) : ''}</time></li>)}</ul> : <EmptyState icon={<CalendarDays />} title={ar ? 'مفيش مواعيد في اليوم ده' : 'Nothing scheduled for this day'} description={ar ? 'أضف درسًا أو مهمة أو امتحانًا ليظهر هنا.' : 'Add a lesson, task or exam to see it here.'} action={<CalendarItemDialog ar={ar} subjects={subjects} selectedDay={selectedDay} onSaved={() => void refresh()} />} />}
      </Card>
    </section>
  </div>
}

function CalendarItemDialog({ ar, subjects, selectedDay, onSaved }: { ar: boolean; subjects: AcademicSubject[]; selectedDay: string; onSaved: () => void }) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setPending(true)
    try {
      await createPlannerItem({
        title: String(form.get('title') ?? ''),
        itemType: String(form.get('type') ?? 'task') as PlannerItemType,
        subjectId: String(form.get('subject') ?? '') || null,
        dueAt: String(form.get('due') ?? '') || null,
        details: String(form.get('details') ?? ''),
      })
      setOpen(false)
      toast.success(ar ? 'تمت إضافة الموعد للتقويم.' : 'Calendar item added.')
      onSaved()
    } catch {
      toast.error(ar ? 'راجع البيانات وحاول مرة أخرى.' : 'Check the details and try again.')
    } finally { setPending(false) }
  }
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild><Button size="sm" variant="outline"><Plus />{ar ? 'إضافة موعد' : 'Add item'}</Button></DialogTrigger>
    <DialogContent><DialogTitle>{ar ? 'إضافة موعد دراسي' : 'Add an academic item'}</DialogTitle><DialogDescription>{ar ? 'الموعد يظل خاصًا بحسابك.' : 'This item stays private to your account.'}</DialogDescription>
      <form onSubmit={submit} className="mt-5 space-y-4">
        <div><Label htmlFor="calendar-item-title">{ar ? 'العنوان' : 'Title'}</Label><Input id="calendar-item-title" name="title" required maxLength={180} /></div>
        <div><Label htmlFor="calendar-item-type">{ar ? 'النوع' : 'Type'}</Label><Select id="calendar-item-type" name="type" defaultValue="task"><option value="lesson">{ar ? 'درس' : 'Lesson'}</option><option value="task">{ar ? 'مهمة' : 'Task'}</option><option value="homework">{ar ? 'واجب' : 'Homework'}</option><option value="exam">{ar ? 'امتحان' : 'Exam'}</option></Select></div>
        <div><Label htmlFor="calendar-item-subject">{ar ? 'المادة' : 'Subject'}</Label><Select id="calendar-item-subject" name="subject"><option value="">{ar ? 'بدون مادة' : 'No subject'}</option>{subjects.map(subject => <option key={subject.id} value={subject.id}>{subject.title}</option>)}</Select></div>
        <div><Label htmlFor="calendar-item-due">{ar ? 'التاريخ والوقت' : 'Date and time'}</Label><Input id="calendar-item-due" name="due" type="datetime-local" required defaultValue={`${selectedDay}T09:00`} /></div>
        <div><Label htmlFor="calendar-item-details">{ar ? 'التفاصيل' : 'Details'}</Label><Textarea id="calendar-item-details" name="details" maxLength={5000} /></div>
        <Button type="submit" disabled={pending}>{pending ? <LoaderCircle className="animate-spin" /> : <CirclePlus />}{ar ? 'حفظ الموعد' : 'Save item'}</Button>
      </form>
    </DialogContent>
  </Dialog>
}
