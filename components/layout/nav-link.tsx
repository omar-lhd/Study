'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useT } from '@/components/providers/preferences-provider'
import { ACCOUNT_NAV, PRIMARY_NAV, isActivePath } from '@/config/navigation'
import { Sparkles, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

type Variant = 'sidebar' | 'bottom' | 'topbar'

function NavGlyph({ Icon, featured, className }: { Icon: LucideIcon; featured?: boolean; className?: string }) {
  return (
    <span className={cn('relative inline-flex items-center justify-center', className)}>
      <Icon className="size-5" aria-hidden="true" />
      {featured ? <Sparkles className="absolute -end-2 -top-1 size-3 text-brand-secondary" strokeWidth={2.2} aria-hidden="true" /> : null}
    </span>
  )
}

export function NavLink({ href, variant }: { href: string; variant: Variant }) {
  const item = [...PRIMARY_NAV, ...ACCOUNT_NAV].find((entry) => entry.href === href)
  const pathname = usePathname()
  const t = useT()
  if (!item) return null
  const active = isActivePath(pathname, item.href)
  const Icon = item.icon
  const featured = item.href === '/study'
  const label = t(item.labelKey)

  if (variant === 'topbar') return (
    <Link href={item.href} aria-label={label} aria-current={active ? 'page' : undefined} title={label}
      className={cn('nafas-interactive inline-flex size-11 items-center justify-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', active ? 'nafas-nav-active text-primary' : 'text-muted-foreground hover:bg-secondary hover:text-foreground')}>
      <NavGlyph Icon={Icon} featured={featured} />
    </Link>
  )

  if (variant === 'bottom') return (
    <Link href={item.href} aria-current={active ? 'page' : undefined} aria-label={label}
      className={cn('nafas-interactive relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[0.7rem] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring', active ? 'text-primary' : 'text-muted-foreground hover:text-foreground')}>
      <span className={cn('flex h-7 w-12 items-center justify-center rounded-full transition-all duration-200', active && 'nafas-nav-active')}>
        <NavGlyph Icon={Icon} featured={featured} className={cn('transition-transform duration-200', active && 'scale-110')} />
      </span>
      <span className="max-w-full truncate">{label}</span>
      {active ? <span aria-hidden="true" className="absolute bottom-0 h-0.5 w-5 rounded-full nafas-brand-gradient" /> : null}
    </Link>
  )

  return (
    <Link href={item.href} title={label} aria-current={active ? 'page' : undefined}
      className={cn('nafas-interactive relative flex min-h-11 items-center justify-center gap-3 rounded-xl px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:justify-start',
        active ? 'nafas-nav-active text-primary' : 'text-muted-foreground hover:bg-secondary hover:text-foreground')}>
      <NavGlyph Icon={Icon} featured={featured} className="shrink-0" />
      <span className="sr-only lg:not-sr-only">{label}</span>
    </Link>
  )
}
