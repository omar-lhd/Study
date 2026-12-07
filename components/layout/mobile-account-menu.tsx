'use client'

import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import Link from 'next/link'
import { LogOut, type LucideIcon } from 'lucide-react'
import { ACCOUNT_NAV } from '@/config/navigation'
import { usePreferences } from '@/components/providers/preferences-provider'
import { SignOutConfirmationDialog } from '@/components/layout/sign-out-confirmation-dialog'
import { cn } from '@/lib/utils'

type MenuItem = { href?: string; label: string; icon: LucideIcon; signOut?: boolean }

export function MobileAccountMenu() {
  const { t, locale } = usePreferences()
  const rootRef = useRef<HTMLDivElement>(null)
  const pressTimer = useRef<number | null>(null)
  const longPressed = useRef(false)
  const [open, setOpen] = useState(false)
  const [revealed, setRevealed] = useState<string | null>(null)
  const [showSignOut, setShowSignOut] = useState(false)

  const items: MenuItem[] = [
    ...ACCOUNT_NAV.map(item => ({ href: item.href, label: t(item.labelKey), icon: item.icon })),
    { label: locale === 'ar' ? 'تسجيل الخروج' : 'Sign out', icon: LogOut, signOut: true },
  ]

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) {
        setOpen(false); setRevealed(null)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setOpen(false); setRevealed(null) }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  useEffect(() => () => {
    if (pressTimer.current !== null) window.clearTimeout(pressTimer.current)
  }, [])

  const toggle = () => { setOpen(value => !value); setRevealed(null) }
  const revealOnPress = (key: string) => {
    longPressed.current = false
    if (pressTimer.current !== null) window.clearTimeout(pressTimer.current)
    pressTimer.current = window.setTimeout(() => {
      longPressed.current = true
      setRevealed(key)
    }, 360)
  }
  const stopPress = () => {
    if (pressTimer.current !== null) window.clearTimeout(pressTimer.current)
    pressTimer.current = null
  }

  const activate = (item: MenuItem, key: string, event: MouseEvent<HTMLAnchorElement>) => {
    if (longPressed.current) {
      longPressed.current = false
      event.preventDefault()
      return
    }
    if (revealed !== key) {
      event.preventDefault()
      setRevealed(key)
      return
    }
    setOpen(false)
    if (item.signOut) { event.preventDefault(); setShowSignOut(true) }
  }

  return (
    <div ref={rootRef} className="relative flex items-center">
      <button
        type="button"
        aria-label={locale === 'ar' ? 'القائمة' : 'Menu'}
        aria-expanded={open}
        aria-controls="nafas-account-popover"
        onClick={toggle}
        className={cn(
          'nafas-menu-trigger nafas-interactive relative z-[52] flex size-11 shrink-0 items-center justify-center rounded-full',
          'border border-white/15 bg-white/[0.075] text-foreground shadow-[inset_0_1px_0_rgb(255_255_255/.16),0_8px_24px_rgb(0_0_0/.18)]',
          'backdrop-blur-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
          open && 'nafas-menu-trigger-open',
        )}
      >
        <span className="nafas-menu-glyph" aria-hidden="true"><i /><i /><i /></span>
      </button>

      {open ? (
        <>
          <button type="button" tabIndex={-1} aria-hidden="true" className="nafas-menu-scrim fixed inset-0 z-40 cursor-default" onClick={() => { setOpen(false); setRevealed(null) }} />
          <div id="nafas-account-popover" role="menu" aria-label={locale === 'ar' ? 'إجراءات الحساب' : 'Account actions'}
            className="nafas-account-popover absolute start-0 top-[3.35rem] z-50 flex min-w-14 flex-col items-stretch gap-1 rounded-[1.35rem] border border-white/15 p-2">
            <span className="nafas-menu-glint pointer-events-none absolute inset-x-4 top-0 h-px" />
            {items.map((item, index) => {
              const key = item.href ?? 'sign-out'
              const Icon = item.icon
              const isRevealed = revealed === key
              const content = <>
                <span className={cn('nafas-account-icon flex size-10 shrink-0 items-center justify-center rounded-[.9rem] border border-white/10 bg-white/[.055]', item.signOut && 'text-danger')}>
                  <Icon className="size-[1.15rem]" strokeWidth={1.8} aria-hidden="true" />
                </span>
                <span className={cn('nafas-account-label whitespace-nowrap text-[.82rem] font-medium', isRevealed && 'is-visible')}>{item.label}</span>
              </>
              const common = {
                role: 'menuitem' as const,
                className: cn('nafas-account-item group relative flex min-h-11 items-center gap-3 rounded-xl px-1.5 text-start text-muted-foreground hover:bg-white/[.07] hover:text-foreground focus-visible:bg-white/[.08] focus-visible:text-foreground',
                  isRevealed && 'is-revealed text-foreground', item.signOut && 'hover:text-danger'),
                style: { animationDelay: `${index * 48}ms` } as CSSProperties,
                onPointerDown: () => revealOnPress(key),
                onPointerUp: stopPress,
                onPointerLeave: stopPress,
                onContextMenu: (event: MouseEvent) => event.preventDefault(),
              }
              return item.href ? (
                <Link key={key} href={item.href} {...common} onClick={event => activate(item, key, event)}>{content}</Link>
              ) : (
                <button key={key} type="button" {...common} onClick={() => {
                  if (longPressed.current) { longPressed.current = false; return }
                  if (revealed !== key) setRevealed(key)
                  else { setOpen(false); setShowSignOut(true) }
                }}>{content}</button>
              )
            })}
          </div>
        </>
      ) : null}
      <SignOutConfirmationDialog open={showSignOut} onOpenChange={setShowSignOut} />
    </div>
  )
}
