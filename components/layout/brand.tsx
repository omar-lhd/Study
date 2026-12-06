'use client'

import Link from 'next/link'
import { usePreferences } from '@/components/providers/preferences-provider'
import { cn } from '@/lib/utils'

/** Nafas signature ribbon mark: a continuous focus wave with a rising point of progress. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn('nafas-brand-gradient flex size-10 shrink-0 items-center justify-center rounded-2xl shadow-panel', className)}>
      <svg viewBox="0 0 40 40" className="size-8" fill="none">
        <defs><linearGradient id="nafas-mark" x1="5" y1="8" x2="35" y2="34" gradientUnits="userSpaceOnUse"><stop stopColor="#D5B5FF"/><stop offset=".48" stopColor="#7867F7"/><stop offset="1" stopColor="#36C9C6"/></linearGradient></defs>
        <path d="M7 29V17.5C7 12.8 12.5 10.7 15.5 14L25 25.1C28.1 28.7 33 26.5 33 21.8V17" stroke="url(#nafas-mark)" strokeWidth="7.2" strokeLinecap="round" strokeLinejoin="round"/>
        <circle cx="33" cy="9" r="4.5" fill="#36C9C6"/>
      </svg>
    </span>
  )
}

export function Brand({ showName = true }: { showName?: boolean }) {
  const { t } = usePreferences()
  return <Link href="/" className="flex min-w-0 items-center gap-3" aria-label={t('app.name')}>
    <BrandMark className="rounded-xl" />
    {showName ? <span className="min-w-0 leading-tight"><span className="block truncate text-sm font-extrabold tracking-tight">{t('app.name')}</span><span className="block text-[0.7rem] text-muted-foreground">{t('app.workingName')}</span></span> : null}
  </Link>
}
