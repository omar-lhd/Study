'use client'

import Link from 'next/link'
import { useId } from 'react'
import { usePreferences } from '@/components/providers/preferences-provider'
import { cn } from '@/lib/utils'

/** Nafas signature ribbon mark: a continuous focus wave with a rising point of progress. */
export function BrandMark({ className }: { className?: string }) {
  const gradientId = useId().replace(/:/g, '')
  return (
    <span aria-hidden="true" className={cn('nafas-brand-gradient flex size-10 shrink-0 items-center justify-center rounded-2xl shadow-panel', className)}>
      <svg viewBox="0 0 48 48" className="size-8" fill="none">
        <defs><linearGradient id={gradientId} x1="7" y1="31" x2="41" y2="12" gradientUnits="userSpaceOnUse"><stop stopColor="#36C9C6"/><stop offset=".42" stopColor="#7867F7"/><stop offset=".76" stopColor="#A855F7"/><stop offset="1" stopColor="#36C9C6"/></linearGradient></defs>
        <path d="M8.5 36V22.2C8.5 12.6 20.3 9.3 26.2 16.7L32.4 24.4C36.5 29.5 43.5 26.6 43.5 20.4V15.7" stroke={`url(#${gradientId})`} strokeWidth="9.2" strokeLinecap="round" strokeLinejoin="round"/>
        <circle cx="39.2" cy="8.6" r="5.2" fill="#36C9C6"/>
      </svg>
    </span>
  )
}

export function Brand({ showName = true }: { showName?: boolean }) {
  const { locale } = usePreferences()
  return <Link href="/" className="flex min-w-0 items-center gap-3" aria-label="Nafas">
    <BrandMark className="rounded-xl" />
    {showName ? <span className="min-w-0 leading-tight"><span dir="ltr" style={{ fontFamily: "var(--font-brand)" }} className="block truncate text-base font-semibold tracking-[0.01em]">Nafas</span><span className="block text-[0.65rem] font-medium tracking-wide text-muted-foreground">{locale === 'ar' ? 'تنفّس · ركّز · أنجز' : 'Breathe · Focus · Achieve'}</span></span> : null}
  </Link>
}
