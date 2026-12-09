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
      className={cn('nafas-interactive inline-flex size-11 items-center justify-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring¶»§q«^