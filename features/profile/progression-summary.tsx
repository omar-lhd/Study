'use client'

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Award, Clock3, Flame, RefreshCw, Sparkles, TrendingUp, ShoppingBag } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states'
import { usePreferences } from '@/components/providers/preferences-provider'
import { cloudRest, getValidCloudSession } from '@/lib/chats/cloud-client'
import { getLevelProgress, getProgressionLevel, getProgressionRank } from '@/lib/progression/economy'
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
}
type Reward = { reward_key: string; reward_type: 'profile_title'|'profile_badge'; title: Record<string,string>; description: Record<string,string>; cost_xp: number }
type RewardClaim = { reward_key: string; cost_xp: number; claimed_at: string }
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
  const [rewards, setRewards] = useState<Reward[]>([])
  const [claims, setClaims] = useState<RewardClaim[]>([])
  const [equippedReward, setEquippedReward] = useState<string | null>(null)
  const [rewardBusy, setRewardBusy] = useState('')
  const [rewardError, setRewardError] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const refresh = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError('')
    try {
      const session = await getValidCloudSession()
      const [summaryRows, recentLedger, ruleRows, earnedRows, definitionRows, rewardRows, claimRows, profileRows] = await Promise.all([
        cloudRest<Summary[]>('rpc/get_my_progress_summary', { method: 'POST', body: '{}' }),
        listMyXpLedger(8),
        listMyProgressionRules(),
        listMyAchievements(),
        listEnabledAchievementDefinitions(),
        cloudRest<Reward[]>('progression_reward_catalog?select=reward_key,reward_type,title,description,cost_xp&enabled=eq.true&order=cost_xp.asc').catch(() => []),
        cloudRest<RewardClaim[]>('member_reward_claims?select=reward_key,cost_xp,claimed_at&order=claimed_at.desc').catch(() => []),
        cloudRest<Array<{ equipped_progression_reward: string | null }>>('profiles?select=equipped_progression_reward&id=eq.' + encodeURIComponent(session.user.id) + '&limit=1').catch(() => []),
      ])
      setSummary(summaryRows[0] ?? null)
      setLedger(recentLedger)
      setRules(ruleRows)
      setAchievements(earnedRows)
      setDefinitions(definitionRows)
      setRewards(rewardRows)
      setClaims(claimRows)
      setEquippedReward(profileRows[0]?.equipped_progression_reward ?? null)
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
  const availableXp = Math.max(0, (summary?.xp_total ?? 0) - claims.reduce((total, claim) => total + claim.cost_xp, 0))
  const level = getProgressionLevel(summary?.xp_total ?? 0)
  const rank = getProgressionRank(summary?.xp_total ?? 0)
  const levelProgress = getLevelProgress(summary?.xp_total ?? 0)
  const titleFor = (definition: AchievementDefinition) => definition.title[ar ? 'ar' : 'en'] || definition.title.en || definition.achievement_key
  const descriptionFor = (definition: AchievementDefinition) => definition.description[ar ? 'ar' : 'en'] || definition.description.en || ''
  const rewardTitle = (reward: Reward) => reward.title[ar ? 'ar' : 'en'] || reward.title.en || reward.reward_key
  const rewardDescription = (reward: Reward) => reward.description[ar ? 'ar' : 'en'] || reward.description.en || ''

  async function redeemReward(reward: Reward) {
    setRewardBusy(reward.reward_key); setRewardError('')
    try {
      await cloudRest('rpc/claim_progression_reward', { method: 'POST', body: JSON.stringify({ p_reward_key: reward.reward_key }) })
      await refresh()
    } catch (cause) {
      const code = cause instanceof Error ? cause.message : ''
      setRewardError(code.includes('INSUFFICIENT_XP') ? (ar ? 'رصيد XP غير كافٍ لهذه المكافأة.' : 'Not enough available XP for this reward.') : code.includes('REWARD_ALREADY_CLAIMED') ? (ar ? 'سبق أن حصلت على هذه المكافأة.' : 'You already claimed this reward.') : (ar ? 'تعذر استبدال النقاط الآن.' : 'Could not redeem this reward right now.'))
    } finally { setRewardBusy('') }
  }
  async function equipReward(rewardKey: string | null) {
    setRewardBusy(rewardKey ?? 'none'); setRewardError('')
    try {
      await cloudRest('rpc/equip_progression_reward', { method: 'POST', body: JSON.stringify({ p_reward_key: rewardKey }) })
      setEquippedReward(rewardKey)
    } catch {
      setRewardError(ar ? 'تعذر تفعيل المكافأة على الملف الشخصي.' : 'Could not equip this profile reward.')
    } finally { setRewardBusy('') }
  }

  return (
    <Card variant="panel" className="space-y-4">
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
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Metric icon={<Sparkles className="size-4"/>} label={ar ? 'إجمالي XP' : 'Total XP'} value={summary.xp_total.toLocaleString(ar ? 'ar-EG' : 'en-US')}/>
          <Metric icon={<Flame className="size-4"/>} label={ar ? 'التتابع الحالي' : 'Current streak'} value={summary.current_streak.toLocaleString(ar ? 'ar-EG' : 'en-US')}/>
          <Metric icon={<TrendingUp className="size-4"/>} label={ar ? 'أفضل تتابع' : 'Longest streak'} value={summary.longest_streak.toLocaleString(ar ? 'ar-EG' : 'en-US')}/>
          <Metric icon={<Award className="size-4"/>} label={ar ? 'الإنجازات' : 'Achievements'} value={summary.achievements_count.toLocaleString(ar ? 'ar-EG' : 'en-US')}/>
        </div>
        <div className="rounded-xl border border-primary/15 bg-primary/5 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-xs text-muted-foreground">{ar ? 'المستوى والرتبة' : 'Level and rank'}</p><p className="mt-1 text-lg font-semibold">{(ar ? 'المستوى ' : 'Level ') + level} · {({newcomer: ar ? 'مبتدئ' : 'Newcomer', focused: ar ? 'مركّز' : 'Focused', scholar: ar ? 'باحث' : 'Scholar', mentor: ar ? 'مرشد' : 'Mentor', master: ar ? 'خبير' : 'Master'} as Record<string,string>)[rank]}</p></div><p className="text-sm font-semibold text-primary">{availableXp.toLocaleString(ar ? 'ar-EG' : 'en-US')} {ar ? 'XP متاح' : 'XP available'}</p></div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary transition-[width]" style={{width: levelProgress.progress + '%'}}/></div>
          <p className="mt-1 text-xs text-muted-foreground">{levelProgress.next === levelProgress.current ? (ar ? 'وصلت إلى أعلى مستوى متاح حاليًا.' : 'You reached the current top level.') : (ar ? 'التقدم إلى المستوى التالي: ' : 'Progress to next level: ') + levelProgress.current + ' / ' + levelProgress.next + ' XP'}</p>
        </div>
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
        {rewards.length ? <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">{ar ? 'متجر المكافآت' : 'Reward shop'}</h3><span className="text-xs text-muted-foreground">{ar ? 'رصيدك المتاح: ' : 'Available balance: '}{availableXp} XP</span></div>
          {rewardError ? <p role="alert" className="text-sm text-danger">{rewardError}</p> : null}
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{rewards.map(reward => {
            const claimed = claims.some(claim => claim.reward_key === reward.reward_key)
            const equipped = equippedReward === reward.reward_key
            return <article key={reward.reward_key} className="rounded-xl border border-border p-3">
              <div className="flex items-center gap-2"><ShoppingBag className="size-4 text-primary"/><p className="text-sm font-semibold">{rewardTitle(reward)}</p></div>
              <p className="mt-1 min-h-9 text-xs text-muted-foreground">{rewardDescription(reward)}</p>
              <p className="mt-2 text-xs font-semibold text-primary">{reward.cost_xp} XP</p>
              {claimed ? <Button size="sm" variant={equipped ? 'secondary' : 'outline'} className="mt-2 w-full" disabled={rewardBusy !== '' || equipped} onClick={() => void equipReward(reward.reward_key)}>{equipped ? (ar ? 'مفعّل' : 'Equipped') : (ar ? 'تفعيل' : 'Equip')}</Button> : <Button size="sm" className="mt-2 w-full" disabled={rewardBusy !== '' || availableXp < reward.cost_xp} onClick={() => void redeemReward(reward)}>{rewardBusy === reward.reward_key ? (ar ? 'جارٍ الاستبدال…' : 'Redeeming…') : (ar ? 'استبدال' : 'Redeem')}</Button>}
            </article>
          })}</div>
        </section> : null}
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">{ar ? 'قواعد التقدم' : 'Progression rules'}</h3>
          <div className="flex flex-wrap gap-2">{rules.map(rule => <span key={rule.rule_key} className="rounded-full border border-border px-3 py-1.5 text-xs">{rule.category.replaceAll('_', ' ')} · {rule.enabled ? (rule.points !== null && rule.points > 0 ? (ar ? rule.points + ' نقطة' : rule.points + ' points') : rule.eligibility?.track_streak === true ? (ar ? 'التتابع فقط' : 'Streak only') : (ar ? 'مفعّلة' : 'Enabled')) : (ar ? 'متوقفة' : 'Off')}</span>)}</div>
          <p className="text-xs text-muted-foreground">{ar ? 'الجلسة الجماعية المؤهلة تمنح ١٥ XP بعد ١٥ دقيقة موثقة، بحد أقصى ٣ مكافآت خلال ٢٤ ساعة. جلسات الفرد لا تمنح XP حتى يصبح مؤقتها موثقًا من الخادم.' : 'A verified shared session earns 15 XP after 15 minutes, capped at three awards per rolling 24 hours. Solo sessions remain unrewarded until their timer is server-verified.'}</p>
        </div>
      </> : <EmptyState title={ar ? 'بيانات التقدم غير متاحة' : 'Progress summary unavailable'} action={<Button variant="outline" onClick={() => void refresh(true)}>{ar ? 'إعادة المحاولة' : 'Retry'}</Button>}/>}
    </Card>
  )
}

function Metric({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return <div className="rounded-xl border border-border bg-card/60 p-3">
    <div className="flex items-center gap-2 text-xs text-muted-foreground">{icon}{label}</div>
    <p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p>
  </div>
}
