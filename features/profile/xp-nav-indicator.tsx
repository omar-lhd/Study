'use client'

import { useEffect, useRef, useState } from 'react'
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
  const [showLevel, setShowLevel] = useState(false)
  const pressTimer = useRef<number | null>(null)
  const hideTimer = useRef<number | null>(null)
  const longPressed = useRef(false)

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
    return () => {
      active = false
      window.clearInterval(interval)
      if (pressTimer.current !== null) window.clearTimeout(pressTimer.current)
      if (hideTimer.current !== null) window.clearTimeout(hideTimer.current)
    }
  }, [])

  const clearPress = () => {
    if (pressTimer.current !== null) window.clearTimeout(pressTimer.current)
    pressTimer.current = null
  }

  const startPress = () => {
    longPressed.current = false
    clearPress()
    if (hideTimer.current !== null) window.clearTimeout(hideTimer.current)
    pressTimer.current = window.setTimeout(() => {
      longPressed.current = true
      setShowLevel(true)
      hideTimer.current = window.setTimeout(() => setShowLevel(false), 1800)
    }, 480)
  }

  const activate = (event: React.MouseEvent<HTMLAnchorElement>) => {
    clearPress()
    if (longPressed.current) {
      event.preventDefault()
      longPressed.current = false
      return
    }
    setShowLevel(false)
  }

  const value = summary
    ? summary.xp_total.toLocaleString(ar ? 'ar-EG' : 'en-US')
    : unavailable ? (ar ? 'غير متاح' : 'Unavailable') : '…'
  const label = summary
    ? (ar ? `إجمالي ${value} نقطة خبرة، المستوى ${summary.level}. اضغط مطولًا لعرض المستوى.` : `Total ${value} XP, level ${summary.level}. Press and hold to view your level.`)
    : (ar ? 'نقاط الخبرة' : 'Experience points')

  return (
    <span className="relative inline-flex shrink-0">
      <Link
        href="/xp"
        aria-label={label}
        title={ar ? 'اضغط مطولًا لعرض المستوى' : 'Press and hold to view your level'}
        onPointerDown={startPress}
        onPointerUp={clearPress}
        onPointerLeave={clearPress}
        onPointerCancel={clearPress}
        onContextMenu={event => event.preventDefault()}
        onClick={activate}
        className={compact
          ? 'inline-flex min-h-9 items-center gap-1.5 rounded-full border border-primary/20 bg-primary/5 px-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-primary/10'
          : 'inline-flex min-h-10 items-center gap-2 rounded-xl border border-primary/20 bg-primary/5 px-3 text-sm font-semibold text-foreground transition-colors hover:bg-primary/10'}
      >
        <Sparkles className="size-4 shrink-0 text-primary" />
        <span className="tabular-nums" dir="ltr">{value}</span>
        <span className="text-[.68rem] font-semibold text-muted-foreground">XP</span>
      </Link>
      {showLevel && summary ? (
        <span role="status" className="pointer-events-none absolute inset-x-0 -bottom-9 z-50 mx-auto w-max rounded-full border border-white/15 bg-[var(--elevated)] px-3 py-1 text-xs font-semibold text-foreground shadow-lg backdrop-blur-xl">
          {ar ? `المستوى ${summary.level}` : `Level ${summary.level}`}
        </span>
      ) : null}
    </span>
  )
}
