'use client'

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Award, Clock3, Flame, RefreshCw, Sparkles, TrendingUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states'
import { usePreferences } from '@/components/providers/preferences-provider'
import { cloudRest } from '@/lib/chats/cloud-client'
import { ProgressAnalytics } from '@/features/profile/progress-analytics'
import {
  listMyXpLedger,
  listMyProgressionRules,
  listMyAchievements,
  listEnabledAchievementDefinitions,
  type ProgressionLedgerEntry,
  type ProgressionRuleConfig,
  type MemberAchievement,
} from '@/features/study/sessions/use-sessions'

type Summary = {
  xp_total: number
  current_streak: number
  longest_streak: number
  next_deadline_at: string | null
  cycle_hours: 48
  achievements_count: number
  level: number
  rank: string
  xp_into_level: number
  xp_for_next_level: number
  level_progress_percent: number
  summit_stars: number
}
type AchievementDefinition = {
  id: string
  achievement_key: string
  title: Record<string, string>
  description: Record<string, string>
  eligibility: Record<string, unknown>
}

export function ProgressionSummary() {
  const { locale } = usePreferences()
  const ar = locale === 'ar'
  const [summary, setSummary] = useState<Summary | null>(null)
  const [ledger, setLedger] = useState<ProgressionLedgerEntry[]>([])
  const [rules, setRules] = useState<ProgressionRuleConfig[]>([])
  const [achievements, setAchievements] = useState<MemberAchievement[]>([])
  const [definitions, setDefinitions] = useState<AchievementDefinition[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const refresh = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError('')
    try {
      const [summaryRows, recentLedger, ruleRows, earnedRows, definitionRows] = await Promise.all([
        cloudRest<Summary[]>('rpc/get_my_progress_summary', { method: 'POST', body: '{}' }),
        listMyXpLedger(8),
        listMyProgressionRules(),
        listMyAchievements(),
        listEnabledAchievementDefinitions(),
      ])
      setSummary(summaryRows[0] ?? null)
      setLedger(recentLedger)
      setRules(ruleRows)
      setAchievements(earnedRows)
      setDefinitions(definitionRows)
    } catch {
      setError(ar ? 'تعذر تحميل تقدمك. حاول تحديث البيانات.' : 'Could not load your progress. Please retry.')
    } finally {
      if (showLoading) setLoading(false)
    }
  }, [ar])

  useEffect(() => {
    const initial = window.setTimeout(() => void refresh(true), 0)
    const interval = window.setInterval(() => void refresh(), 60_000)
    return () => { window.clearTimeout(initial); window.clearInterval(interval) }
  }, [refresh])

  const earnedIds = useMemo(() => new Set(achievements.map(item => item.achievement_id)), [achievements])
  const titleFor = (definition: AchievementDefinition) => definition.title[ar ? 'ar' : 'en'] || definition.title.en || definition.achievement_key
  const descriptionFor = (definition: AchievementDefinition) => definition.description[ar ? 'ar' : 'en'] || definition.description.en || ''

  return (
    <Card id="progression" variant="panel" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{ar ? 'تقدم المذاكرة' : 'Study progress'}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{ar ? 'ملخص خاص بحسابك، محسوب من السجل المحفوظ على الخادم.' : 'A private account summary calculated from your server-side history.'}</p>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => void refresh(true)} disabled={loading}>
          <RefreshCw className={loading ? 'size-4 animate-spin' : 'size-4'}/>{ar ? 'تحديث' : 'Refresh'}
        </Button>
      </div>
      {loading ? <LoadingState label={ar ? 'جاري تحميل تقدمك…' : 'Loading your progress…'}/> : error ? <ErrorState title={error} action={<Button variant="outline" onClick={() => void refresh(true)}>{ar ? 'إعادة المحاولة' : 'Retry'}</Button>}/> : summary ? <>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <Metric icon={<Sparkles className="size-4"/>} label={ar ? 'إجمالي XP' : 'Total XP'} value={summary.xp_total.toLocaleString(ar ? 'ar-EG' : 'en-US')}/>
          <Metric icon={<Flame className="size-4"/>} label={ar ? 'التتابع الحالي' : 'Current streak'} value={summary.current_streak.toLocaleString(ar ? 'ar-EG' : 'en-US')}/>
          <Metric icon={<TrendingUp className="size-4"/>} label={ar ? 'أفضل تتابع' : 'Longest streak'} value={summary.longest_streak.toLocaleString(ar ? 'ar-EG' : 'en-US')}/>
          <Metric icon={<Award className="size-4"/>} label={ar ? 'الإنجازات' : 'Achievements'} value={summary.achievements_count.toLocaleString(ar ? 'ar-EG' : 'en-US')}/>
          <Metric icon={<TrendingUp className="size-4"/>} label={ar ? 'المستوى' : 'Level'} value={summary.level.toLocaleString(ar ? 'ar-EG' : 'en-US')}/>
        </div>
        <section className="rounded-xl border border-border bg-card/60 p-3 space-y-2">
          <div className="flex items-center justify-between gap-3 text-sm"><span className="font-semibold">{ar ? 'رتبتك' : 'Your rank'}: {rankLabel(summary.rank, ar)}</span><span className="text-muted-foreground tabular-nums">{summary.summit_stars > 0 ? (ar ? `نجوم القمة ${summary.summit_stars}` : `Summit Stars ${summary.summit_stars}`) : `${summary.xp_into_level.toLocaleString(ar ? 'ar-EG' : 'en-US')} / ${summary.xp_for_next_level.toLocaleString(ar ? 'ar-EG' : 'en-US')} XP`}</span></div>
          <div className="h-2.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={ar ? 'التقدم للمستوى التالي' : 'Progress to next level'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={summary.level_progress_percent}><div className="h-full rounded-full bg-primary transition-[width]" style={{width: `${Math.max(0, Math.min(100, summary.level_progress_percent))}%`}} /></div>
          <p className="text-xs text-muted-foreground">{ar ? 'التقدم يعتمد على نقاط XP الدائمة، ولا تُخصم النقاط عند تفويت دورة مذاكرة.' : 'Progress uses lifetime XP. Missing a study cycle never removes earned points.'}</p>
        </section>
        <ProgressAnalytics />
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/15 bg-primary/5 p-3 text-sm">
          <span className="inline-flex items-center gap-2 font-medium"><Clock3 className="size-4 text-primary"/>{ar ? 'دورة التتابع 48 ساعة' : '48-hour streak cycle'}</span>
          <span className="text-xs text-muted-foreground">{summary.next_deadline_at ? (ar ? 'الموعد التالي: ' : 'Next deadline: ') + new Intl.DateTimeFormat(ar ? 'ar-EG' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(summary.next_deadline_at)) : (ar ? 'لا يوجد موعد نشط حتى الآن' : 'No active streak deadline yet')}</span>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <section className="space-y-2">
            <h3 className="text-sm font-semibold">{ar ? 'آخر نقاط مسجلة' : 'Recent recorded XP'}</h3>
            {ledger.length ? <ul className="space-y-2">{ledger.map(item => <li key={item.id} className="flex items-start justify-between gap-3 rounded-lg border border-border px-3 py-2"><div className="min-w-0"><p className="truncate text-sm">{item.reason}</p><p className="text-xs text-muted-foreground">{item.category.replaceAll('_', ' ')}</p></div><span className="shrink-0 text-sm font-semibold text-primary" dir="ltr">+{item.points} XP</span></li>)}</ul> : <p className="rounded-lg border border-dashed border-border p-3 text-sm text-muted-foreground">{ar ? 'لم تُسجل نقاط بعد.' : 'No XP has been recorded yet.'}</p>}
          </section>
          <section className="space-y-2">
            <h3 className="text-sm font-semibold">{ar ? 'الإنجازات' : 'Achievements'}</h3>
            {definitions.length ? <ul className="space-y-2">{definitions.map(definition => {
              const earned = earnedIds.has(definition.id)
              return <li key={definition.id} className="rounded-lg border border-border px-3 py-2">
                <div className="flex items-center justify-between gap-2"><p className="text-sm font-medium">{titleFor(definition)}</p><span className={earned ? 'text-xs text-emerald-600' : 'text-xs text-muted-foreground'}>{earned ? (ar ? 'مكتمل' : 'Earned') : (ar ? 'لم يُكتسب بعد' : 'Not earned')}</span></div>
                {descriptionFor(definition) ? <p className="mt-1 text-xs text-muted-foreground">{descriptionFor(definition)}</p> : null}
              </li>
            })}</ul> : <p className="rounded-lg border border-dashed border-border p-3 text-sm text-muted-foreground">{ar ? 'لا توجد إنجازات مفعّلة بعد.' : 'No achievements are enabled yet.'}</p>}
          </section>
        </div>
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">{ar ? 'قواعد التقدم' : 'Progression rules'}</h3>
          <div className="grid gap-2 sm:grid-cols-2">{rules.map(rule => {
            const ruleLabels: Record<string, { ar: string; en: string }> = {
              achievement_awarded: { ar: 'مكافأة الإنجاز', en: 'Achievement reward' },
              focus_credit: { ar: 'وقت التركيز الموثق', en: 'Verified focus time' },
              group_participation: { ar: 'المشاركة الجماعية', en: 'Group participation' },
              helping: { ar: 'مساعدة الآخرين', en: 'Helping others' },
              individual_study: { ar: 'المذاكرة الفردية', en: 'Individual study' },
              quality_session: { ar: 'جلسة مذاكرة عالية الجودة', en: 'Quality study session' },
              session_goal_met: { ar: 'تحقيق هدف الجلسة', en: 'Session goal reached' },
              shared_study: { ar: 'المذاكرة المشتركة', en: 'Shared study' },
              streak_cycle_completed: { ar: 'إكمال دورة الاستمرارية', en: 'Streak cycle completed' },
              task_completed: { ar: 'إكمال مهمة', en: 'Task completed' },
            }
            const label = ruleLabels[rule.rule_key] ?? { ar: rule.rule_key, en: rule.rule_key }
            const status = !rule.enabled
              ? (ar ? 'متوقفة' : 'Disabled')
              : rule.points !== null
                ? (ar ? `${rule.points} نقطة` : `${rule.points} XP`)
                : (ar ? 'مفعّلة · النقاط غير محددة هنا' : 'Enabled · points not set here')
            return <div key={rule.rule_key} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-xs">
              <span className="font-medium">{label[ar ? 'ar' : 'en']}</span>
              <span className={rule.enabled ? 'text-emerald-600' : 'text-muted-foreground'}>{status}</span>
            </div>
          })}</div>
          <p className="text-xs text-muted-foreground">{ar ? 'المستويات والرتب والمكافآت لا تُعرض قبل اعتماد قواعدها؛ لن تُضاف قيم أو عتبات افتراضية.' : 'Levels, ranks and rewards stay hidden until their rules are approved; no default point values or thresholds are invented.'}</p>
        </div>
      </> : <EmptyState title={ar ? 'بيانات التقدم غير متاحة' : 'Progress summary unavailable'} action={<Button variant="outline" onClick={() => void refresh(true)}>{ar ? 'إعادة المحاولة' : 'Retry'}</Button>}/>}
    </Card>
  )
}

function rankLabel(rank: string, ar: boolean) {
  if (!ar) return rank
  const labels: Record<string,string> = { Spark: 'شرارة', Rhythm: 'إيقاع', Focus: 'تركيز', Flow: 'انسياب', Depth: 'عمق', Mastery: 'إتقان', Summit: 'قمة' }
  return labels[rank] ?? rank
}

function Metric({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return <div className="rounded-xl border border-border bg-card/60 p-3">
    <div className="flex items-center gap-2 text-xs text-muted-foreground">{icon}{label}</div>
    <p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p>
  </div>
}
