'use client'

import { useEffect, useMemo, useState } from 'react'
import { Activity, ArrowLeftRight, Clock3, Flame, Sparkles } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { usePreferences } from '@/components/providers/preferences-provider'
import { useSessions, listMyXpLedger } from '@/features/study/sessions/use-sessions'
import { elapsedMs } from '@/lib/sessions/logic'

const USAGE_KEY = 'nafas:foreground-usage:v1'
type MetricKey = 'app' | 'study' | 'xp'
type DayValue = { key: string; label: string; value: number }

function dateKey(date: Date) {
  return [date.getFullYear(), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')].join('-')
}
function readUsage(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(USAGE_KEY) || '{}') as Record<string, number> } catch { return {} }
}
function formatDuration(seconds: number, ar: boolean) {
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return ar ? `${minutes} دقيقة` : `${minutes} min`
  const hours = Math.floor(minutes / 60), rest = minutes % 60
  return ar ? `${hours} س ${rest} د` : `${hours}h ${rest}m`
}

/** Tracks only foreground time on this device; no background or hidden-tab time is counted. */
export function AppUsageTracker() {
  useEffect(() => {
    let last = Date.now()
    const tick = () => {
      const now = Date.now()
      if (document.visibilityState === 'visible' && document.hasFocus()) {
        const elapsed = Math.min(30, Math.max(0, (now-last)/1000))
        if (elapsed > 0) {
          const key = dateKey(new Date(now))
          const data = readUsage()
          data[key] = Math.round((data[key] || 0) + elapsed)
          const keys = Object.keys(data).sort()
          for (const old of keys.slice(0, Math.max(0, keys.length-120))) delete data[old]
          localStorage.setItem(USAGE_KEY, JSON.stringify(data))
          window.dispatchEvent(new CustomEvent('nafas:usage-updated'))
        }
      }
      last = now
    }
    const timer = window.setInterval(tick, 15000)
    const reset = () => { last = Date.now() }
    document.addEventListener('visibilitychange', reset)
    window.addEventListener('focus', reset)
    window.addEventListener('blur', reset)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', reset); window.removeEventListener('focus', reset); window.removeEventListener('blur', reset) }
  }, [])
  return null
}

export function ProgressAnalytics() {
  const { locale } = usePreferences()
  const ar = locale === 'ar'
  const sessions = useSessions()
  const [metric, setMetric] = useState<MetricKey>('study')
  const [selected, setSelected] = useState('')
  const [usage, setUsage] = useState<Record<string, number>>({})
  const [xp, setXp] = useState<Record<string, number>>({})
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const refresh = () => { setUsage(readUsage()); setNow(Date.now()) }
    refresh()
    window.addEventListener('nafas:usage-updated', refresh)
    const timer = window.setInterval(refresh, 30000)
    return () => { window.removeEventListener('nafas:usage-updated', refresh); window.clearInterval(timer) }
  }, [])
  useEffect(() => {
    let alive = true
    listMyXpLedger(500).then(rows => {
      if (!alive) return
      const totals: Record<string, number> = {}
      for (const row of rows) {
        const key = dateKey(new Date(row.occurred_at))
        totals[key] = (totals[key] || 0) + row.points
      }
      setXp(totals)
    }).catch(() => setXp({}))
    return () => { alive = false }
  }, [])

  const days = useMemo<DayValue[]>(() => {
    const result: DayValue[] = []
    for (let offset=6; offset>=0; offset--) {
      const date = new Date(now)
      date.setHours(12,0,0,0)
      date.setDate(date.getDate()-offset)
      const key = dateKey(date)
      const sessionsForDay = sessions.sessions.filter(s => s.startedAt && dateKey(new Date(s.startedAt)) === key)
      const studySeconds = sessionsForDay.reduce((sum,s) => sum + Math.round(elapsedMs(s, now)/1000), 0)
      const value = metric === 'app' ? usage[key] || 0 : metric === 'xp' ? xp[key] || 0 : studySeconds
      result.push({ key, label: new Intl.DateTimeFormat(ar?'ar-EG':'en-US',{weekday:'short'}).format(date), value })
    }
    return result
  }, [now, sessions.sessions, metric, usage, xp, ar])

  useEffect(() => { if (!selected || !days.some(day=>day.key===selected)) setSelected(days[days.length-1]?.key || '') }, [days, selected])
  const max = Math.max(1, ...days.map(day=>day.value))
  const chosen = days.find(day=>day.key===selected) || days[days.length-1]
  const total = days.reduce((sum,day)=>sum+day.value,0)
  const average = total/7
  const todayValue = days[days.length-1]?.value || 0
  const previousValue = days[days.length-2]?.value || 0
  const change = previousValue > 0 ? Math.round(((todayValue-previousValue)/previousValue)*100) : null
  const title = metric==='app' ? (ar?'وقت استخدام التطبيق':'App usage') : metric==='xp' ? (ar?'النقاط المكتسبة':'XP earned') : (ar?'وقت المذاكرة':'Study time')
  const valueLabel = (value:number) => metric==='xp' ? `${value.toLocaleString(ar?'ar-EG':'en-US')} XP` : formatDuration(value,ar)

  return <Card id="progress-analytics" variant="panel" className="space-y-4 scroll-mt-24">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><div className="flex items-center gap-2"><Activity className="size-5 text-primary"/><h3 className="font-semibold">{ar?'تحليلات نشاطك':'Your activity analytics'}</h3></div><p className="mt-1 text-xs text-muted-foreground">{ar?'آخر 7 أيام · اختر أي يوم لعرض تفاصيله':'Last 7 days · Select a day to inspect its details'}</p></div>
      <span className="rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-[11px] text-primary">{ar?'تحديث تلقائي':'Live updates'}</span>
    </div>
    <div className="grid grid-cols-3 gap-1 rounded-2xl border border-border bg-background/45 p-1">
      {(['study','app','xp'] as MetricKey[]).map(key=><button key={key} type="button" onClick={()=>setMetric(key)} className={`min-h-10 rounded-xl px-2 text-xs font-medium transition-all ${metric===key?'bg-gradient-to-r from-violet-500/25 to-cyan-400/20 text-foreground shadow-sm':'text-muted-foreground hover:text-foreground'}`}>{key==='study'?(ar?'المذاكرة':'Study'):key==='app'?(ar?'التطبيق':'App'):'XP'}</button>)}
    </div>
    <div className="rounded-2xl border border-border/80 bg-gradient-to-br from-card/90 via-card/70 to-primary/5 p-3 sm:p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-xs text-muted-foreground">{title}</p><p className="mt-1 text-2xl font-bold tabular-nums">{valueLabel(todayValue)}</p><p className="mt-1 text-[11px] text-muted-foreground">{ar?'اليوم مقارنة بالأمس':'Today vs yesterday'}</p></div>
        <div className="rounded-xl border border-border/70 bg-background/45 px-3 py-2 text-end"><p className="text-xs text-muted-foreground">{change===null?(ar?'بداية التتبع':'Tracking started'):change>=0?(ar?'زيادة عن أمس':'Up from yesterday'):(ar?'أقل من أمس':'Down from yesterday')}</p><p className={`mt-0.5 text-lg font-bold tabular-nums ${change===null?'text-muted-foreground':change>=0?'text-emerald-400':'text-amber-400'}`}>{change===null?'—':`${change>0?'+':''}${change}%`}</p></div>
      </div>
      <div className="mt-5 grid grid-cols-7 items-end gap-2" role="group" aria-label={title}>
        {days.map(day=><button key={day.key} type="button" onClick={()=>setSelected(day.key)} aria-pressed={selected===day.key} aria-label={`${day.label}: ${valueLabel(day.value)}`} className="group flex min-w-0 flex-col items-center gap-2">
          <span className="flex h-32 w-full items-end justify-center rounded-xl bg-background/35 p-1.5">
            <span className={`w-full rounded-lg bg-gradient-to-t from-indigo-500/50 via-violet-400 to-cyan-300 shadow-[0_0_18px_rgba(139,92,246,.16)] transition-all duration-500 group-hover:brightness-110 ${selected===day.key?'ring-2 ring-primary ring-offset-2 ring-offset-card':''}`} style={{height:`${Math.max(day.value>0?7:2,day.value/max*100)}%`}}/>
          </span>
          <span className={`text-[10px] ${selected===day.key?'font-bold text-primary':'text-muted-foreground'}`}>{day.label}</span>
        </button>)}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3 text-xs"><span className="text-muted-foreground">{ar?'متوسط اليوم':'Daily average'}</span><span className="font-semibold tabular-nums">{valueLabel(Math.round(average))}</span></div>
    </div>
    {chosen?<div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <div className="rounded-xl border border-border bg-background/35 p-3"><p className="text-xs text-muted-foreground">{ar?'اليوم المحدد':'Selected day'}</p><p className="mt-1 font-semibold">{new Intl.DateTimeFormat(ar?'ar-EG':'en-US',{dateStyle:'full'}).format(new Date(chosen.key+'T12:00:00'))}</p></div>
      <div className="rounded-xl border border-border bg-background/35 p-3"><p className="text-xs text-muted-foreground">{title}</p><p className="mt-1 text-lg font-bold tabular-nums">{valueLabel(chosen.value)}</p></div>
      <div className="col-span-2 rounded-xl border border-border bg-background/35 p-3 sm:col-span-1"><p className="text-xs text-muted-foreground">{ar?'إجمالي الأسبوع':'7-day total'}</p><p className="mt-1 text-lg font-bold tabular-nums">{valueLabel(total)}</p></div>
    </div>:null}
    {metric==='app'?<p className="text-[11px] text-muted-foreground">{ar?'وقت استخدام التطبيق يُقاس على هذا الجهاز فقط أثناء ظهور التطبيق في المقدمة؛ لا يشمل العمل في الخلفية، ولا تتم مزامنته بين الأجهزة.':'App foreground time is measured on this device only while the app is visible; background time is excluded and this metric is not synced across devices.'}</p>:metric==='study'?<p className="text-[11px] text-muted-foreground">{ar?'يعتمد وقت المذاكرة على جلساتك المسجلة. الجلسات القديمة التي لا تحتوي على وقت بداية لا تدخل في الرسم.':'Study time uses your recorded sessions. Older sessions without a start timestamp are not included.'}</p>:<p className="text-[11px] text-muted-foreground">{ar?'النقاط محسوبة من سجل XP المحفوظ في حسابك.':'XP is aggregated from the ledger saved to your account.'}</p>}
  </Card>
}
