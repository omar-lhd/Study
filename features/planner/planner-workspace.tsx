'use client'

import { useEffect, useState } from 'react'
import { BookOpen, Check, CirclePlus, ClipboardCheck, LoaderCircle, Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input, Label, Select, Textarea } from '@/components/ui/field'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states'
import { usePreferences } from '@/components/providers/preferences-provider'
import { createChapter, createPlannerItem, createSubject, deleteChapter, deletePlannerItem, deleteSubject, loadPlanner, setPlannerItemCompleted, updateChapter, updatePlannerItem, updateSubject, type AcademicChapter, type AcademicSubject, type PlannerItem } from '@/lib/planner/service'
import type { PlannerItemType } from '@/lib/planner/validation'

function message(error: unknown, ar = false) {
  const code = error instanceof Error ? error.message : ''
  if (code === 'TITLE_INVALID') return ar ? 'اكتب عنوانًا صحيحًا.' : 'Enter a valid title.'
  if (code === 'COLOR_INVALID') return ar ? 'اختر لونًا صالحًا.' : 'Choose a valid colour.'
  if (code === 'DETAILS_INVALID') return ar ? 'التفاصيل أطول من المسموح.' : 'The details are too long.'
  if (code === 'CHAPTER_SUBJECT_MISMATCH') return ar ? 'الفصل المحدد لا يتبع المادة المختارة.' : 'The selected chapter belongs to a different subject.'
  return ar ? 'حصلت مشكلة أثناء حفظ التغييرات. حاول مرة أخرى.' : 'Something went wrong while saving your changes. Please try again.'
}

export function PlannerWorkspace({ section = 'overview' }: { section?: string }) {
  const { locale } = usePreferences()
  const ar = locale === 'ar'
  const [subjects, setSubjects] = useState<AcademicSubject[]>([])
  const [chapters, setChapters] = useState<AcademicChapter[]>([])
  const [taskStatusFilter, setTaskStatusFilter] = useState<'all' | 'pending' | 'in_progress' | 'completed'>('all')
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'low' | 'normal' | 'high' | 'urgent'>('all')
  const [items, setItems] = useState<PlannerItem[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')

  async function refresh() {
    setState('loading')
    try {
      const next = await loadPlanner()
      setSubjects(next.subjects)
      setChapters(next.chapters)
      setItems(next.items)
      setState('ready')
    } catch (error) {
      setState('error')
      toast.error(message(error, ar))
    }
  }

  useEffect(() => {
    const initial = window.setTimeout(() => void refresh(), 0)
    return () => window.clearTimeout(initial)
  }, [])

  useEffect(() => {
    const checkReminders = () => {
      const now = Date.now()
      for (const item of items) {
        if (!item.remind_at || item.status === 'completed' || Date.parse(item.remind_at) > now) continue
        const key = `psc:planner-reminder:${item.id}:${item.remind_at}`
        try {
          if (window.localStorage.getItem(key)) continue
          toast.info(ar ? `تذكير: ${item.title}` : `Reminder: ${item.title}`)
          if ('Notification' in window && Notification.permission === 'granted') {
            try { new Notification(ar ? 'تذكير دراسي' : 'Study reminder', { body: item.title }) } catch { /* browser notification may be unavailable */ }
          }
          window.localStorage.setItem(key, '1')
        } catch { /* Keep the in-app reminder usable if storage is blocked. */ }
      }
    }
    checkReminders()
    const timer = window.setInterval(checkReminders, 30_000)
    return () => window.clearInterval(timer)
  }, [items, ar])

  const sectionTypes: Record<string, PlannerItemType[]> = {
    lessons: ['lesson'],
    tasks: ['task', 'homework'],
    exams: ['exam'],
  }
  const selectedTypes = sectionTypes[section]
  const baseSectionItems = selectedTypes ? items.filter((item) => selectedTypes.includes(item.item_type)) : items
  const sectionItems = section === 'tasks' ? baseSectionItems.filter(item => (taskStatusFilter === 'all' || item.status === taskStatusFilter) && (priorityFilter === 'all' || item.priority === priorityFilter)) : baseSectionItems
  const openItems = sectionItems.filter((item) => item.status !== 'completed')
  const completedItems = sectionItems.filter((item) => item.status === 'completed')
  const completedCount = completedItems.length
  const showSubjects = section === 'overview' || section === 'subjects'
  const showItems = section !== 'subjects'
  const showSubjectAction = showSubjects
  const showItemAction = section !== 'subjects'
  const sectionTitles = ar
    ? { overview: 'مخططك', subjects: 'المواد الدراسية', lessons: 'الدروس', tasks: 'المهام والواجبات', exams: 'الامتحانات', schedule: 'جدولك الدراسي', calendar: 'التقويم الدراسي' }
    : { overview: 'Your planner', subjects: 'Subjects', lessons: 'Lessons', tasks: 'Tasks & homework', exams: 'Exams', schedule: 'Study schedule', calendar: 'Academic calendar' }
  const sectionDescriptions = ar
    ? { overview: 'موادك ومهامك وامتحاناتك الخاصة في مكان واحد.', subjects: 'نظّم المواد الدراسية بالألوان.', lessons: 'الدروس المسجلة في خطتك الدراسية.', tasks: 'تابع المهام والواجبات ومواعيد تسليمها.', exams: 'مواعيد الامتحانات والاستعداد لها.', schedule: 'كل مواعيدك الدراسية القادمة.', calendar: 'عرض المواعيد المسجلة في خطتك.' }
    : { overview: 'Private subjects, tasks, homework and exams in one place.', subjects: 'Organise your subjects with colours.', lessons: 'Lessons saved in your academic plan.', tasks: 'Track tasks, homework and due dates.', exams: 'Exam dates and preparation.', schedule: 'All upcoming academic commitments.', calendar: 'Your saved academic dates in one place.' }
  const copy = ar
    ? { title: sectionTitles[section as keyof typeof sectionTitles] ?? sectionTitles.overview, description: sectionDescriptions[section as keyof typeof sectionDescriptions] ?? sectionDescriptions.overview, subjects: 'المواد', items: 'القادم', emptySubjects: 'أضف أول مادة عشان ترتب مهامك عليها.', emptyItems: 'مفيش عناصر مسجلة في القسم ده لسه.', addSubject: 'أضف مادة', addItem: 'أضف عنصر', retry: 'حاول تاني', completed: 'مكتمل', details: 'التفاصيل', history: 'العناصر المكتملة', undo: 'إعادة فتح' }
    : { title: sectionTitles[section as keyof typeof sectionTitles] ?? sectionTitles.overview, description: sectionDescriptions[section as keyof typeof sectionDescriptions] ?? sectionDescriptions.overview, subjects: 'Subjects', items: 'Coming up', emptySubjects: 'Add your first subject to organise your work.', emptyItems: 'Nothing has been added to this section yet.', addSubject: 'Add subject', addItem: 'Add item', retry: 'Try again', completed: 'Completed', details: 'Details', history: 'Completed items', undo: 'Reopen' }

  if (state === 'loading') return <LoadingState label={ar ? 'جاري تحميل المخطط' : 'Loading planner'} />
  if (state === 'error') return <ErrorState title={ar ? 'مقدرناش نحمّل المخطط' : 'Could not load planner'} action={<Button variant="outline" onClick={() => void refresh()}>{copy.retry}</Button>} />

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1"><h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{copy.title}</h1><p className="text-sm text-muted-foreground sm:text-base">{copy.description}</p></div>
        <div className="flex gap-2">
          {showSubjectAction ? <SubjectDialog label={copy.addSubject} position={subjects.length} onCreated={() => void refresh()} ar={ar} /> : null}
          {showItemAction ? <ItemDialog label={copy.addItem} subjects={subjects} chapters={chapters} onCreated={() => void refresh()} ar={ar} /> : null}
        </div>
      </header>

      {showSubjects ? <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label={copy.subjects}>
        {subjects.map((subject) => <SubjectCard key={subject.id} subject={subject} chapters={chapters.filter(chapter => chapter.subject_id === subject.id)} ar={ar} onChanged={() => void refresh()} />)}
        {!subjects.length && <Card className="sm:col-span-2 lg:col-span-3"><EmptyState icon={<BookOpen />} title={copy.emptySubjects} action={<SubjectDialog label={copy.addSubject} position={0} onCreated={() => void refresh()} ar={ar} />} /></Card>}
      </section> : null}

      {showItems ? <>
        <section className="space-y-3" aria-labelledby="planner-items">{section === 'tasks' ? <div className="flex flex-wrap gap-3 rounded-xl border border-border bg-card p-3"><div className="min-w-40 flex-1"><Label htmlFor="task-status-filter">{ar ? 'الحالة' : 'Status'}</Label><Select id="task-status-filter" value={taskStatusFilter} onChange={event => setTaskStatusFilter(event.target.value as typeof taskStatusFilter)}><option value="all">{ar ? 'كل الحالات' : 'All statuses'}</option><option value="pending">{ar ? 'قيد الانتظار' : 'Pending'}</option><option value="in_progress">{ar ? 'قيد التنفيذ' : 'In progress'}</option><option value="completed">{ar ? 'مكتمل' : 'Completed'}</option></Select></div><div className="min-w-40 flex-1"><Label htmlFor="task-priority-filter">{ar ? 'الأولوية' : 'Priority'}</Label><Select id="task-priority-filter" value={priorityFilter} onChange={event => setPriorityFilter(event.target.value as typeof priorityFilter)}><option value="all">{ar ? 'كل الأولويات' : 'All priorities'}</option><option value="low">{ar ? 'منخفضة' : 'Low'}</option><option value="normal">{ar ? 'عادية' : 'Normal'}</option><option value="high">{ar ? 'مرتفعة' : 'High'}</option><option value="urgent">{ar ? 'عاجلة' : 'Urgent'}</option></Select></div></div> : null}<div className="flex items-center justify-between"><h2 id="planner-items" className="text-lg font-semibold">{copy.items}</h2>{completedCount ? <span className="text-sm text-muted-foreground">{completedCount} {copy.completed.toLowerCase()}</span> : null}</div>
          <Card padding="none" className="overflow-hidden">
            {openItems.length ? <ul className="divide-y divide-border">{openItems.map((item) => <PlannerRow key={item.id} item={item} subjects={subjects} chapters={chapters} ar={ar} onChanged={() => void refresh()} />)}</ul> : <EmptyState icon={<ClipboardCheck />} title={copy.emptyItems} action={<ItemDialog label={copy.addItem} subjects={subjects} chapters={chapters} onCreated={() => void refresh()} ar={ar} />} />}
          </Card>
        </section>
        {completedItems.length ? <section className="space-y-3"><h2 className="text-lg font-semibold">{copy.history}</h2><Card padding="none" className="overflow-hidden"><ul className="divide-y divide-border">{completedItems.map((item) => <PlannerRow key={item.id} item={item} subjects={subjects} ar={ar} onChanged={() => void refresh()} />)}</ul></Card></section> : null}
      </> : null}
    </div>
  )
}

function PlannerRow({ item, subjects, chapters, ar, onChanged }: { item: PlannerItem; subjects: AcademicSubject[]; chapters: AcademicChapter[]; ar: boolean; onChanged: () => void }) {
  const [pending, setPending] = useState(false)
  const completable = item.item_type === 'task' || item.item_type === 'homework'
  const due = item.due_at ? new Intl.DateTimeFormat(ar ? 'ar-EG' : 'en-US', { dateStyle: 'medium' }).format(new Date(item.due_at)) : null
  const reminder = item.remind_at ? new Intl.DateTimeFormat(ar ? 'ar-EG' : 'en-US', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(item.remind_at)) : null
  const statusLabel = ar ? (item.status === 'completed' ? 'مكتمل' : item.status === 'in_progress' ? 'قيد التنفيذ' : 'قيد الانتظار') : (item.status === 'completed' ? 'Completed' : item.status === 'in_progress' ? 'In progress' : 'Pending')
  const priorityLabel = ar ? ({ low: 'منخفضة', normal: 'عادية', high: 'مرتفعة', urgent: 'عاجلة' }[item.priority]) : item.priority
  async function toggleCompletion() { setPending(true); try { await setPlannerItemCompleted(item, !item.completed_at); onChanged() } catch (error) { toast.error(message(error, ar)); setPending(false) } }
  return <li className="flex items-start gap-3 px-4 py-3"><span className="mt-2 size-2 shrink-0 rounded-full" style={{ backgroundColor: item.subject?.color ?? 'var(--color-muted-foreground)' }} /><div className="min-w-0 flex-1"><p className={item.completed_at ? 'font-medium text-muted-foreground line-through' : 'font-medium'}>{item.title}</p><p className="text-sm text-muted-foreground">{item.subject?.title ?? (ar ? 'بدون مادة' : 'No subject')}{item.chapter?.title ? ` · ${item.chapter.title}` : ''}{due ? ` · ${due}` : ''}</p><div className="mt-1 flex flex-wrap gap-1.5"><span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] text-muted-foreground">{statusLabel}</span><span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] text-muted-foreground">{priorityLabel}</span>{item.category ? <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] text-muted-foreground">{item.category}</span> : null}{reminder ? <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] text-primary">{ar ? 'تذكير' : 'Reminder'} · {reminder}</span> : null}</div>{item.details ? <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{item.details}</p> : null}</div><div className="flex shrink-0 items-center gap-1">{completable ? <Button aria-label={ar ? (item.completed_at ? 'إعادة فتح المهمة' : 'إنهاء المهمة') : (item.completed_at ? 'Reopen task' : 'Complete task')} variant="outline" size="sm" disabled={pending} onClick={() => void toggleCompletion()}>{pending ? <LoaderCircle className="animate-spin" /> : item.completed_at ? (ar ? 'إعادة فتح' : 'Reopen') : <Check />}</Button> : <span className="rounded-full bg-secondary px-2 py-1 text-xs text-muted-foreground">{item.item_type}</span>}<PlannerItemEditDialog item={item} subjects={subjects} chapters={chapters} ar={ar} onSaved={onChanged} /><DeleteRecordDialog ar={ar} label={item.title} onDelete={() => deletePlannerItem(item.id).then(() => { toast.success(ar ? 'تم حذف العنصر.' : 'Item deleted.'); onChanged() })} /></div></li>
}

function SubjectCard({ subject, chapters, ar, onChanged }: { subject: AcademicSubject; chapters: AcademicChapter[]; ar: boolean; onChanged: () => void }) {
  return <Card variant="panel" className="space-y-3">
    <div className="flex items-start gap-3">
      <span className="mt-1 size-3 shrink-0 rounded-full" style={{ backgroundColor: subject.color }} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{subject.title}</p>
        {subject.stage ? <p className="text-xs text-muted-foreground">{subject.stage}</p> : null}
        {subject.description ? <p className="mt-1 text-sm text-muted-foreground">{subject.description}</p> : null}
      </div>
      <SubjectEditDialog subject={subject} position={subject.position} ar={ar} onSaved={onChanged} />
      <DeleteRecordDialog ar={ar} label={subject.title} onDelete={() => deleteSubject(subject.id).then(() => { toast.success(ar ? 'تم حذف المادة.' : 'Subject deleted.'); onChanged() })} />
    </div>
    <div className="space-y-2 border-t border-border pt-3">
      <div className="flex items-center justify-between gap-2"><h3 className="text-xs font-semibold text-muted-foreground">{ar ? 'الفصول والوحدات' : 'Chapters & units'}</h3><ChapterDialog subjectId={subject.id} position={chapters.length} ar={ar} onSaved={onChanged} /></div>
      {chapters.length ? <ul className="space-y-2">{chapters.map(chapter => <li key={chapter.id} className="flex items-start gap-2 rounded-lg bg-secondary/50 px-3 py-2">
        <BookOpen className="mt-0.5 size-4 shrink-0 text-primary" />
        <div className="min-w-0 flex-1"><p className="text-sm font-medium">{chapter.title}</p>{chapter.description ? <p className="text-xs text-muted-foreground">{chapter.description}</p> : null}</div>
        <ChapterEditDialog chapter={chapter} ar={ar} onSaved={onChanged} />
        <DeleteRecordDialog ar={ar} label={chapter.title} onDelete={() => deleteChapter(chapter.id).then(() => { toast.success(ar ? 'تم حذف الفصل.' : 'Chapter deleted.'); onChanged() })} />
      </li>)}</ul> : <p className="text-xs text-muted-foreground">{ar ? 'لم تضف فصولًا لهذه المادة بعد.' : 'No chapters added to this subject yet.'}</p>}
    </div>
  </Card>
}

function ChapterDialog({ subjectId, position, ar, onSaved }: { subjectId: string; position: number; ar: boolean; onSaved: () => void }) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  async function submit(form: FormData) {
    setPending(true)
    try {
      await createChapter({ subjectId, title: String(form.get('title') ?? ''), description: String(form.get('description') ?? ''), position })
      setOpen(false); toast.success(ar ? 'تمت إضافة الفصل.' : 'Chapter added.'); onSaved()
    } catch (error) { toast.error(message(error, ar)) } finally { setPending(false) }
  }
  return <Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button size="sm" variant="ghost"><Plus />{ar ? 'إضافة فصل' : 'Add chapter'}</Button></DialogTrigger><DialogContent><DialogTitle>{ar ? 'فصل جديد' : 'New chapter'}</DialogTitle><DialogDescription>{ar ? 'نظّم الدروس داخل المادة.' : 'Organise lessons within this subject.'}</DialogDescription><form action={submit} className="mt-4 space-y-3"><div><Label htmlFor={`chapter-title-${subjectId}`}>{ar ? 'اسم الفصل' : 'Chapter name'}</Label><Input id={`chapter-title-${subjectId}`} name="title" required maxLength={120} /></div><div><Label htmlFor={`chapter-description-${subjectId}`}>{ar ? 'الوصف' : 'Description'}</Label><Textarea id={`chapter-description-${subjectId}`} name="description" maxLength={2000} /></div><Button type="submit" disabled={pending}>{pending ? <LoaderCircle className="animate-spin" /> : <CirclePlus />}{ar ? 'حفظ الفصل' : 'Save chapter'}</Button></form></DialogContent></Dialog>
}

function ChapterEditDialog({ chapter, ar, onSaved }: { chapter: AcademicChapter; ar: boolean; onSaved: () => void }) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  async function submit(form: FormData) {
    setPending(true)
    try {
      await updateChapter(chapter.id, { title: String(form.get('title') ?? ''), description: String(form.get('description') ?? ''), position: chapter.position })
      setOpen(false); toast.success(ar ? 'تم تحديث الفصل.' : 'Chapter updated.'); onSaved()
    } catch (error) { toast.error(message(error, ar)) } finally { setPending(false) }
  }
  return <Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button size="sm" variant="ghost" aria-label={ar ? 'تعديل الفصل' : 'Edit chapter'}><Pencil /></Button></DialogTrigger><DialogContent><DialogTitle>{ar ? 'تعديل الفصل' : 'Edit chapter'}</DialogTitle><form action={submit} className="mt-4 space-y-3"><div><Label htmlFor={`chapter-edit-title-${chapter.id}`}>{ar ? 'اسم الفصل' : 'Chapter name'}</Label><Input id={`chapter-edit-title-${chapter.id}`} name="title" required maxLength={120} defaultValue={chapter.title} /></div><div><Label htmlFor={`chapter-edit-description-${chapter.id}`}>{ar ? 'الوصف' : 'Description'}</Label><Textarea id={`chapter-edit-description-${chapter.id}`} name="description" maxLength={2000} defaultValue={chapter.description} /></div><Button type="submit" disabled={pending}>{pending ? <LoaderCircle className="animate-spin" /> : <Pencil />}{ar ? 'حفظ التعديلات' : 'Save changes'}</Button></form></DialogContent></Dialog>
}

function SubjectDialog({ label, position, onCreated, ar }: { label: string; position: number; onCreated: () => void; ar: boolean }) {
  const [open, setOpen] = useState(false); const [pending, setPending] = useState(false)
  async function submit(form: FormData) { setPending(true); try { await createSubject({ title: String(form.get('title') ?? ''), stage: String(form.get('stage') ?? ''), description: String(form.get('description') ?? ''), color: String(form.get('color') ?? '#6d5dfc'), position }); setOpen(false); onCreated() } catch (error) { toast.error(message(error, ar)) } finally { setPending(false) } }
  return <Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button variant="outline" size="sm"><Plus />{label}</Button></DialogTrigger><DialogContent><DialogTitle>{label}</DialogTitle><DialogDescription>{ar ? 'المادة دي هتفضل خاصة بحسابك.' : 'This subject stays private to your account.'}</DialogDescription><form action={submit} className="mt-5 space-y-4"><div><Label htmlFor="subject-title">{ar ? 'اسم المادة' : 'Subject name'}</Label><Input id="subject-title" name="title" required maxLength={80} autoFocus /></div><div><Label htmlFor="subject-stage">{ar ? 'المرحلة الدراسية' : 'Academic stage'}</Label><Input id="subject-stage" name="stage" maxLength={80} placeholder={ar ? 'مثال: الصف الثالث الثانوي' : 'e.g. Year 12'} /></div><div><Label htmlFor="subject-description">{ar ? 'وصف المادة' : 'Subject description'}</Label><Textarea id="subject-description" name="description" maxLength={1000} /></div><div><Label htmlFor="subject-color">{ar ? 'اللون' : 'Colour'}</Label><Input id="subject-color" name="color" type="color" defaultValue="#6d5dfc" /></div><Button type="submit" disabled={pending}>{pending ? <LoaderCircle className="animate-spin" /> : <CirclePlus />}{ar ? 'حفظ المادة' : 'Save subject'}</Button></form></DialogContent></Dialog>
}

function ItemDialog({ label, subjects, chapters, onCreated, ar }: { label: string; subjects: AcademicSubject[]; chapters: AcademicChapter[]; onCreated: () => void; ar: boolean }) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  async function submit(form: FormData) {
    setPending(true)
    try {
      const chapterId = String(form.get('chapter') ?? '') || null
      const selectedSubjectId = String(form.get('subject') ?? '') || null
      const chapter = chapters.find(item => item.id === chapterId)
      if (chapter && selectedSubjectId && chapter.subject_id !== selectedSubjectId) throw new Error('CHAPTER_SUBJECT_MISMATCH')
      await createPlannerItem({
        title: String(form.get('title') ?? ''),
        itemType: String(form.get('type') ?? 'task') as PlannerItemType,
        subjectId: chapter?.subject_id ?? selectedSubjectId,
        chapterId,
        dueAt: String(form.get('due') ?? '') || null,
        remindAt: String(form.get('remind') ?? '') || null,
        priority: String(form.get('priority') ?? 'normal') as 'low' | 'normal' | 'high' | 'urgent',
        category: String(form.get('category') ?? ''),
        details: String(form.get('details') ?? ''),
      })
      setOpen(false)
      onCreated()
    } catch (error) { toast.error(message(error, ar)) } finally { setPending(false) }
  }
  return <Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button size="sm"><Plus />{label}</Button></DialogTrigger><DialogContent><DialogTitle>{label}</DialogTitle><DialogDescription>{ar ? 'أضف مهمة، واجب، درس أو امتحان.' : 'Add a task, homework, lesson or exam.'}</DialogDescription><form action={submit} className="mt-5 space-y-4">
    <div><Label htmlFor="item-title">{ar ? 'العنوان' : 'Title'}</Label><Input id="item-title" name="title" required maxLength={180} autoFocus /></div>
    <div><Label htmlFor="item-type">{ar ? 'النوع' : 'Type'}</Label><Select id="item-type" name="type" defaultValue="task"><option value="task">{ar ? 'مهمة' : 'Task'}</option><option value="homework">{ar ? 'واجب' : 'Homework'}</option><option value="lesson">{ar ? 'درس' : 'Lesson'}</option><option value="exam">{ar ? 'امتحان' : 'Exam'}</option></Select></div>
    <div><Label htmlFor="item-subject">{ar ? 'المادة' : 'Subject'}</Label><Select id="item-subject" name="subject"><option value="">{ar ? 'بدون مادة' : 'No subject'}</option>{subjects.map(subject => <option key={subject.id} value={subject.id}>{subject.title}</option>)}</Select></div>
    <div><Label htmlFor="item-chapter">{ar ? 'الفصل' : 'Chapter'}</Label><Select id="item-chapter" name="chapter"><option value="">{ar ? 'بدون فصل' : 'No chapter'}</option>{chapters.map(chapter => <option key={chapter.id} value={chapter.id}>{subjects.find(subject => subject.id === chapter.subject_id)?.title} · {chapter.title}</option>)}</Select></div>
    <div><Label htmlFor="item-category">{ar ? 'التصنيف' : 'Category'}</Label><Input id="item-category" name="category" maxLength={60} placeholder={ar ? 'مثال: مراجعة، مشروع، قراءة' : 'e.g. Revision, project, reading'} /></div>
    <div><Label htmlFor="item-priority">{ar ? 'الأولوية' : 'Priority'}</Label><Select id="item-priority" name="priority" defaultValue="normal"><option value="low">{ar ? 'منخفضة' : 'Low'}</option><option value="normal">{ar ? 'عادية' : 'Normal'}</option><option value="high">{ar ? 'مرتفعة' : 'High'}</option><option value="urgent">{ar ? 'عاجلة' : 'Urgent'}</option></Select></div>
    <div><Label htmlFor="item-due">{ar ? 'موعد الاستحقاق' : 'Due date'}</Label><Input id="item-due" name="due" type="datetime-local" /></div>
    <div><Label htmlFor="item-remind">{ar ? 'وقت التذكير (يعمل أثناء فتح التطبيق)' : 'Reminder (while the app is open)'}</Label><Input id="item-remind" name="remind" type="datetime-local" /></div>
    <div><Label htmlFor="item-details">{ar ? 'التفاصيل' : 'Details'}</Label><Textarea id="item-details" name="details" maxLength={5000} placeholder={ar ? 'ملاحظات أو تفاصيل إضافية (اختياري)' : 'Notes or extra details (optional)'} /></div>
    <Button type="submit" disabled={pending}>{pending ? <LoaderCircle className="animate-spin" /> : <CirclePlus />}{ar ? 'حفظ' : 'Save'}</Button>
  </form></DialogContent></Dialog>
}

function SubjectEditDialog({ subject, position, ar, onSaved }: { subject: AcademicSubject; position: number; ar: boolean; onSaved: () => void }) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  async function submit(form: FormData) {
    setPending(true)
    try {
      await updateSubject(subject.id, { title: String(form.get('title') ?? ''), stage: String(form.get('stage') ?? ''), description: String(form.get('description') ?? ''), color: String(form.get('color') ?? subject.color), position })
      setOpen(false); toast.success(ar ? 'تم تحديث المادة.' : 'Subject updated.'); onSaved()
    } catch (error) { toast.error(message(error, ar)) } finally { setPending(false) }
  }
  return <Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button size="sm" variant="ghost" aria-label={ar ? 'تعديل المادة' : 'Edit subject'}><Pencil /></Button></DialogTrigger><DialogContent><DialogTitle>{ar ? 'تعديل المادة' : 'Edit subject'}</DialogTitle><DialogDescription>{ar ? 'حدّث اسم المادة أو لونها.' : 'Update the subject name or colour.'}</DialogDescription><form action={submit} className="mt-5 space-y-4"><div><Label htmlFor={`subject-edit-${subject.id}`}>{ar ? 'اسم المادة' : 'Subject name'}</Label><Input id={`subject-edit-${subject.id}`} name="title" required maxLength={80} defaultValue={subject.title} /></div><div><Label htmlFor={`subject-stage-edit-${subject.id}`}>{ar ? 'المرحلة الدراسية' : 'Academic stage'}</Label><Input id={`subject-stage-edit-${subject.id}`} name="stage" maxLength={80} defaultValue={subject.stage} /></div><div><Label htmlFor={`subject-description-edit-${subject.id}`}>{ar ? 'وصف المادة' : 'Subject description'}</Label><Textarea id={`subject-description-edit-${subject.id}`} name="description" maxLength={1000} defaultValue={subject.description} /></div><div><Label htmlFor={`subject-color-edit-${subject.id}`}>{ar ? 'اللون' : 'Colour'}</Label><Input id={`subject-color-edit-${subject.id}`} name="color" type="color" defaultValue={subject.color} /></div><Button type="submit" disabled={pending}>{pending ? <LoaderCircle className="animate-spin" /> : <Pencil />}{ar ? 'حفظ التعديلات' : 'Save changes'}</Button></form></DialogContent></Dialog>
}

function PlannerItemEditDialog({ item, subjects, chapters, ar, onSaved }: { item: PlannerItem; subjects: AcademicSubject[]; chapters: AcademicChapter[]; ar: boolean; onSaved: () => void }) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  async function submit(form: FormData) {
    setPending(true)
    try {
      const due = String(form.get('due') ?? '')
      const remind = String(form.get('remind') ?? '')
      const chapterId = String(form.get('chapter') ?? '') || null
      const selectedSubjectId = String(form.get('subject') ?? '') || null
      const chapter = chapters.find(candidate => candidate.id === chapterId)
      if (chapter && selectedSubjectId && chapter.subject_id !== selectedSubjectId) throw new Error('CHAPTER_SUBJECT_MISMATCH')
      await updatePlannerItem(item.id, {
        title: String(form.get('title') ?? ''),
        itemType: String(form.get('type') ?? item.item_type) as PlannerItemType,
        subjectId: chapter?.subject_id ?? selectedSubjectId,
        chapterId,
        dueAt: due || null,
        remindAt: remind || null,
        priority: String(form.get('priority') ?? 'normal') as 'low' | 'normal' | 'high' | 'urgent',
        category: String(form.get('category') ?? ''),
        status: String(form.get('status') ?? 'pending') as 'pending' | 'in_progress' | 'completed',
        details: String(form.get('details') ?? ''),
        completedAt: item.completed_at,
      })
      setOpen(false); toast.success(ar ? 'تم تحديث العنصر.' : 'Item updated.'); onSaved()
    } catch (error) { toast.error(message(error, ar)) } finally { setPending(false) }
  }
  const localValue = (value: string | null) => value ? new Date(new Date(value).getTime() - new Date(value).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ''
  return <Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button size="sm" variant="ghost" aria-label={ar ? 'تعديل العنصر' : 'Edit item'}><Pencil /></Button></DialogTrigger><DialogContent><DialogTitle>{ar ? 'تعديل العنصر' : 'Edit item'}</DialogTitle><DialogDescription>{ar ? 'حدّث بيانات العنصر الدراسي.' : 'Update this academic item.'}</DialogDescription><form action={submit} className="mt-5 space-y-4">
    <div><Label htmlFor={`planner-edit-title-${item.id}`}>{ar ? 'العنوان' : 'Title'}</Label><Input id={`planner-edit-title-${item.id}`} name="title" required maxLength={180} defaultValue={item.title} /></div>
    <div><Label htmlFor={`planner-edit-type-${item.id}`}>{ar ? 'النوع' : 'Type'}</Label><Select id={`planner-edit-type-${item.id}`} name="type" defaultValue={item.item_type}><option value="task">{ar ? 'مهمة' : 'Task'}</option><option value="homework">{ar ? 'واجب' : 'Homework'}</option><option value="lesson">{ar ? 'درس' : 'Lesson'}</option><option value="exam">{ar ? 'امتحان' : 'Exam'}</option></Select></div>
    <div><Label htmlFor={`planner-edit-subject-${item.id}`}>{ar ? 'المادة' : 'Subject'}</Label><Select id={`planner-edit-subject-${item.id}`} name="subject" defaultValue={item.subject_id ?? ''}><option value="">{ar ? 'بدون مادة' : 'No subject'}</option>{subjects.map(subject => <option key={subject.id} value={subject.id}>{subject.title}</option>)}</Select></div>
    <div><Label htmlFor={`planner-edit-chapter-${item.id}`}>{ar ? 'الفصل' : 'Chapter'}</Label><Select id={`planner-edit-chapter-${item.id}`} name="chapter" defaultValue={item.chapter_id ?? ''}><option value="">{ar ? 'بدون فصل' : 'No chapter'}</option>{chapters.map(chapter => <option key={chapter.id} value={chapter.id}>{subjects.find(subject => subject.id === chapter.subject_id)?.title} · {chapter.title}</option>)}</Select></div>
    <div><Label htmlFor={`planner-edit-status-${item.id}`}>{ar ? 'الحالة' : 'Status'}</Label><Select id={`planner-edit-status-${item.id}`} name="status" defaultValue={item.status}><option value="pending">{ar ? 'قيد الانتظار' : 'Pending'}</option><option value="in_progress">{ar ? 'قيد التنفيذ' : 'In progress'}</option><option value="completed">{ar ? 'مكتمل' : 'Completed'}</option></Select></div>
    <div><Label htmlFor={`planner-edit-priority-${item.id}`}>{ar ? 'الأولوية' : 'Priority'}</Label><Select id={`planner-edit-priority-${item.id}`} name="priority" defaultValue={item.priority}><option value="low">{ar ? 'منخفضة' : 'Low'}</option><option value="normal">{ar ? 'عادية' : 'Normal'}</option><option value="high">{ar ? 'مرتفعة' : 'High'}</option><option value="urgent">{ar ? 'عاجلة' : 'Urgent'}</option></Select></div>
    <div><Label htmlFor={`planner-edit-category-${item.id}`}>{ar ? 'التصنيف' : 'Category'}</Label><Input id={`planner-edit-category-${item.id}`} name="category" maxLength={60} defaultValue={item.category} /></div>
    <div><Label htmlFor={`planner-edit-due-${item.id}`}>{ar ? 'موعد الاستحقاق' : 'Due date'}</Label><Input id={`planner-edit-due-${item.id}`} name="due" type="datetime-local" defaultValue={localValue(item.due_at)} /></div>
    <div><Label htmlFor={`planner-edit-remind-${item.id}`}>{ar ? 'وقت التذكير (أثناء فتح التطبيق)' : 'Reminder (while the app is open)'}</Label><Input id={`planner-edit-remind-${item.id}`} name="remind" type="datetime-local" defaultValue={localValue(item.remind_at)} /></div>
    <div><Label htmlFor={`planner-edit-details-${item.id}`}>{ar ? 'التفاصيل' : 'Details'}</Label><Textarea id={`planner-edit-details-${item.id}`} name="details" maxLength={5000} defaultValue={item.details} /></div>
    <Button type="submit" disabled={pending}>{pending ? <LoaderCircle className="animate-spin" /> : <Pencil />}{ar ? 'حفظ التعديلات' : 'Save changes'}</Button>
  </form></DialogContent></Dialog>
}

function DeleteRecordDialog({ ar, label, onDelete }: { ar: boolean; label: string; onDelete: () => Promise<unknown> }) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  async function confirm() { setPending(true); try { await onDelete(); setOpen(false) } catch (error) { toast.error(message(error, ar)) } finally { setPending(false) } }
  return <Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button size="sm" variant="ghost" aria-label={ar ? 'حذف' : 'Delete'}><Trash2 /></Button></DialogTrigger><DialogContent><DialogTitle>{ar ? 'تأكيد الحذف' : 'Confirm deletion'}</DialogTitle><DialogDescription>{ar ? `هل تريد حذف "${label}" نهائيًا؟` : `Permanently delete "${label}"?`}</DialogDescription><div className="mt-5 flex justify-end gap-2"><Button variant="outline" onClick={() => setOpen(false)}>{ar ? 'إلغاء' : 'Cancel'}</Button><Button variant="danger" disabled={pending} onClick={() => void confirm()}>{pending ? <LoaderCircle className="animate-spin" /> : <Trash2 />}{ar ? 'حذف' : 'Delete'}</Button></div></DialogContent></Dialog>
}
