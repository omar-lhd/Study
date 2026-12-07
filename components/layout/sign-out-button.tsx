'use client'

import { useState } from 'react'
import { LogOut } from 'lucide-react'
import { SignOutConfirmationDialog } from '@/components/layout/sign-out-confirmation-dialog'
import { usePreferences } from '@/components/providers/preferences-provider'

export function SignOutButton() {
  const { locale } = usePreferences()
  const [open, setOpen] = useState(false)
  const label = locale === 'ar' ? 'تسجيل خروج' : 'Sign out'

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={label}
        title={label}
        className="flex size-10 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
      >
        <LogOut className="size-5" />
        <span className="sr-only">{label}</span>
      </button>
      <SignOutConfirmationDialog open={open} onOpenChange={setOpen} />
    </>
  )
}
