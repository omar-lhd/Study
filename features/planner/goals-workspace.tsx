'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { Check, CirclePlus, LoaderCircle, Pencil, Plus, Target, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input, Label, Textarea } from '@/components/ui/field'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states'
import { usePreferences } from '@/components/providers/preferences-provider'
import { deleteAcademicGoal, loadAcademicGoals, saveAcademicGoal, setAcademicGoalCompleted, type AcademicGoal } from '@/lib/planner/service'

const dateLabel = (value: string | null, locale: string) => value
  ? new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00.000Z`))
  : null

export function GoalsWorkspace() {
  const { locale } = usePreferences()
  const ar = locale === 'ar'
  const [goals, setGoals] = useState<AcademicGoal[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [pendingId, setPendingId] = useState<string | null>(null)

  async function refresh() {
    setState('loading')
    try { setGoals(await loadAcademicGoals()); setState('ready') }
    catch { setState('error'); toast.error(ar ? 'تعذر تحميل أهدافك. حاول مرة أخرى.' : 'Could not load your goals. Please try again.') }
  }

  useEffect(() => { const id = window.setTimeout(() => void refresh(), 0); return () => window.clearTimeout(id) }, [])

  async function toggle(goal: AcademicGoal) {
    setPendingId(goal.id)
    try { await setAcademicGoalCompleted(goal, !goal.completed_at); await refresh() }
    catch { toast.error(ar ? 'تعذر تحديث الهدف.' : 'Could not update the goal.'); setPendingId(null) }
  }

  async function remove(goal: AcademicGoal) {
    setPendingId(goal.id)
    try { await deleteAcademicGoal(goal.id); toast.success(ar ? 'تم حذف الهدف.' : 'Goal deleted.'); await refresh() }
    catch { toast.error(ar ? 'تعذر حذف الهدف.' : 'Could not delete the goal.'); setPendingId(null) }
  }

  const active = goals.filter(goal => !goal.completed_at)
  const completed = goals.filter(goal => Boolean(goal.completed_at))

  if (state === 'loading') return <LoadingState label={ar ? 'جاري تحميل أهدافك' : 'Loading goals'} />
  if (state === 'error') return <ErrorState title={ar ? 'تعذر تحميل الأهداف' : 'Could not load goals'} action={<Button variant="outline" onClick={() => void refresh()}>{ar ? 'حاول تاني' : 'Try again'}</Button>} />

  return <div className="space-y-6">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{ar ? 'أهدافي الدراسية' : 'Study goals'}</h1><p className="mt-1 text-sm text-muted-foreground">{ar ? 'حوّل خطتك لخطوات واضحة تقدر تتابع إنجازها.' : 'Turn your plan into clear milestones you can track.'}</p></div>
      <GoalDialog ar={ar} onSaved={() => void refresh()} />
    </header>
    <section className="grid gap-3 sm:grid-cols-2">
      <Card variant="panel"><p className="text-sm text-muted-foreground">{ar ? 'أهداف نشطة' : 'Active goals'}</p><p className="mt-1 text-3xl font-semibold tabular-nums">{active.length}</p></Card>
      <Card variant="panel"><p className="text-sm text-muted-foreground">{ar ? 'أهداف مكتملة' : 'Completed goals'}</p><p className="mt-1 text-3xl font-semibold tabular-nums">{completed.length}</p></Card>
    </section>
    {!goals.length ? <Card><EmptyState icon={<Target />} title={ar ? 'لسه مفيش أهداف' : 'No goals yet'} description={ar ? 'أضف هدفك الدراسي الأول وحدد موعدًا للوصول إليه.' : 'Add your first study goal and choose a target date.'} action={<GoalDialog ar={ar} onSaved={() => void refresh()} />} /></Card> : null}
    {active.length ? <section className="space-y-3"><h2 className="text-lg font-semibold">{ar ? 'قيد التنفيذ' : 'In progress'}</h2><div className="grid gap-3">{active.map(goal => <GoalRow key={goal.id} goal={goal} ar={ar} pending={pendingId === goal.id} onToggle={() => void toggle(goal)} onDelete={() => void remove(goal)} onSaved={() => void refresh()} />)}</div></section> : null}
    {completed.length ? <section className="space-y-3"><h2 className="text-lg font-semibold">{ar ? 'اكتملت' : 'Completed'}</h2><div className="grid gap-3">{completed.map(goal => <GoalRow key={goal.id} goal={goal} ar={ar} pending={pendingId === goal.id} onToggle={() => void toggle(goal)} onDelete={() => void remove(goal)} onSaved={() => void refresh()} />)}</div></section> : null}
  </div>
}

function GoalRow({ goal, ar, pending, onToggle, onDelete, onSaved }: { goal: AcademicGoal; ar: boolean; pending: boolean; onToggle: () => void; onDelete: () => void; onSaved: () => void }) {
  const target = dateLabel(goal.target_date, ar ? 'ar' : 'en')
  return <Card variant="panel" className="flex flex-wrap items-start gap-3">
    <span className="mt-1 flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary"><Target className="size-4" /></span>
    <div className="min-w-0 flex-1"><p className={goal.completed_at ? 'font-semibold text-muted-foreground line-through' : 'font-semibold'}>{goal.title}</p>{goal.description ? <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{goal.description}</p> : null}{target ? <p className="mt-2 text-xs text-muted-foreground">{ar ? 'الموعد المستهدف' : 'Target'} · {target}</p> : null}</div>
    <div className="flex items-center gap-1">
      <GoalDialog ar={ar} goal={goal} onSaved={onSaved} />
      <Button size="sm" variant="outline" disabled={pending} aria-label={ar ? (goal.completed_at ? 'إعادة فتح الهدف' : 'إكمال الهدف') : (goal.completed_at ? 'Reopen goal' : 'Complete goal')} onClick={onToggle}>{pending ? <LoaderCircle className="animate-spin" /> : <Check />}</Button>
      <DeleteGoalDialog ar={ar} pending={pending} onConfirm={onDelete} />
    </div>
  </Card>
}

function GoalDialog({ ar, goal, onSaved }: { ar: boolean; goal?: AcademicGoal; onSaved: () => void }) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setPending(true)
    try {
      await saveAcademicGoal({ id: goal?.id, title: String(form.get('title') ?? ''), description: String(form.get('description') ?? ''), targetDate: String(form.get('target_date') ?? '') || null })
      setOpen(false)
      toast.success(ar ? 'تم حفظ الهدف.' : 'Goal saved.')
      onSaved()
    } catch {
      toast.error(ar ? 'راجع بيانات الهدف وحاول مرة أخرى.' : 'Check the goal details and try again.')
    } finally { setPending(false) }
  }
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild><Button size="sm" variant={goal ? 'ghost' : 'primary'} aria-label={goal ? (ar ? 'تعديل الهدف' : 'Edit goal') : undefined}>{goal ? <Pencil /> : <><Plus />{ar ? 'هدف جديد' : 'New goal'}</>}</Button></DialogTrigger>
    <DialogContent><DialogTitle>{goal ? (ar ? 'تعديل الهدف' : 'Edit goal') : (ar ? 'هدف دراسي جديد' : 'New study goal')}</DialogTitle><DialogDescription>{ar ? 'بيانات الهدف خاصة بحسابك.' : 'Goal details are private to your account.'}</DialogDescription>
      <form onSubmit={submit} className="mt-5 space-y-4">
        <div><Label htmlFor={goal ? `goal-title-${goal.id}` : 'goal-title'}>{ar ? 'اسم الهدف' : 'Goal title'}</Label><Input id={goal ? `goal-title-${goal.id}` : 'goal-title'} name="title" required maxLength={120} defaultValue={goal?.title ?? ''} /></div>
        <div><Label htmlFor={goal ? `goal-description-${goal.id}` : 'goal-description'}>{ar ? 'التفاصيل' : 'Description'}</Label><Textarea id={goal ? `goal-description-${goal.id}` : 'goal-description'} name="description" maxLength={2000} defaultValue={goal?.description ?? ''} /></div>
        <div><Label htmlFor={goal ? `goal-date-${goal.id}` : 'goal-date'}>{ar ? 'الموعد المستهدف' : 'Target date'}</Label><Input id={goal ? `goal-date-${goal.id}` : 'goal-date'} name="target_date" type="date" defaultValue={goal?.target_date ?? ''} /></div>
        <Button type="submit" disabled={pending}>{pending ? <LoaderCircle className="animate-spin" /> : <CirclePlus />}{ar ? 'حفظ الهدف' : 'Save goal'}</Button>
      </form>
    </DialogContent>
  </Dialog>
}


function DeleteGoalDialog({ ar, pending, onConfirm }: { ar: boolean; pending: boolean; onConfirm: () => void }) {
  const [open, setOpen] = useState(false)
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild><Button size="sm" variant="ghost" disabled={pending} aria-label={ar ? 'حذف الهدف' : 'Delete goal'}><Trash2 /></Button></DialogTrigger>
    <DialogContent><DialogTitle>{ar ? 'حذف الهدف؟' : 'Delete this goal?'}</DialogTitle><DialogDescription>{ar ? 'سيتم حذف الهدف نهائيًا من خطتك الدراسية.' : 'This goal will be permanently removed from your study plan.'}</DialogDescription>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="outline" onClick={() => setOpen(false)}>{ar ? 'إلغاء' : 'Cancel'}</Button>
        <Button variant="danger" disabled={pending} onClick={() => { setOpen(false); onConfirm() }}>{ar ? 'حذف الهدف' : 'Delete goal'}</Button>
      </div>
    </DialogContent>
  </Dialog>
}
