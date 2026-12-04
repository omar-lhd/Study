'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Sparkles } from 'lucide-react'
import { usePreferences } from '@/components/providers/preferences-provider'
import { cloudRest } from '@/lib/chats/cloud-client'

type Summary = { xp_total: number; level: number; rank: string }

export function XpNavIndicator({ compact = false }: { compact?: boolean }) {
  const { locale } = usePreferences()
  const ar = locale === 'ar'
  const [summary, setSummary] = useState<Summary | null>(null)
  const [unavailable, setUnavailable] = useState(false)

  useEffect(() => {
    let active = true
    const refresh = async () => {
      try {
        const rows = await cloudRest<Summary[]>('rpc/get_my_progress_summary', { method: 'POST', body: '{}' })
        if (!active) return
        if (rows[0]) {
          setSummary(rows[0])
          setUnavailable(false)
        } else {
          setSummary(null)
          setUnavailable(true)
        }
      } catch {
        if (active) {
          setSummary(null)
          setUnavailable(true)
        }
      }
    }
    void refresh()
    const interval = window.setInterval(() => void refresh(), 60_000)
    return () => { active = false; window.clearInterval(interval) }
  }, [])

  if (unavailable) {
    return (
      <Link
        href="/profile#progression"
        aria-label={ar ? 'بيانات XP غير متاحة حاليًا' : 'XP data is currently unavailable'}
        role="status"
        className={compact
          ? 'inline-flex min-h-9 items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/5 px-2.5 text-xs font-semibold text-foreground'
          : 'flex min-h-10 items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/5 px-3 text-sm font-semibold text-foreground'}
      >
        <Sparkles className="size-4 shrink-0 text-amber-600" />
        <span>{ar ? 'XP غير متاح' : 'XP unavailable'}</span>
      </Link>
    )
  }

  if (!summary) return null
  return (
    <Link
      href="/profile#progression"
      aria-label={ar ? `المستوى ${summary.level}، ${summary.xp_total} نقطة خبرة` : `Level ${summary.level}, ${summary.xp_total} XP`}
      className={compact
        ? 'inline-flex min-h-9 items-center gap-1.5 rounded-full border border-primary/20 bg-primary/5 px-2.5 text-xs font-semibold text-foreground'
        : 'flex min-h-10 items-center gap-2 rounded-xl border border-primary/20 bg-primary/5 px-3 text-sm font-semibold text-foreground transition-colors hover:bg-primary/10'}
    >
      <Sparkles className="size-4 shrink-0 text-primary" />
      <span className="tabular-nums">{ar ? `مستوى ${summary.level}` : `Lv. ${summary.level}`}</span>
      {!compact ? <span className="ms-auto text-xs font-medium text-muted-foreground tabular-nums">{summary.xp_total.toLocaleString(ar ? 'ar-EG' : 'en-US')} XP</span> : null}
    </Link>
  )
}
