'use client'

import Image from 'next/image'
import Link from 'next/link'
import { usePreferences } from '@/components/providers/preferences-provider'
import { cn } from '@/lib/utils'

/** The approved sixth uploaded artwork, kept intact as the Nafas navigation mark. */
export function BrandMark({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn('flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-xl', className)}><Image src="/brand/nafas-mark.webp" alt="" width={40} height={40} priority className="h-full w-full object-contain" /></span>
}

export function Brand({ showName = true }: { showName?: boolean }) {
  const { locale } = usePreferences()
  return <Link href="/" dir="ltr" className="flex min-w-0 items-center gap-2.5" aria-label="Nafas"><BrandMark />{showName ? <span dir="ltr" className="truncate text-[22px] font-semibold leading-none tracking-[0.01em]" style={{fontFamily:'var(--font-brand)'}}>Nafas</span> : null}</Link>
}
