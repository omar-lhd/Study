'use client'

import { useState } from 'react'
import { Check, LogOut } from 'lucide-react'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { usePreferences } from '@/components/providers/preferences-provider'
import { signOutCloud } from '@/lib/chats/cloud-client'
import { markCurrentDeviceSignedOut } from '@/lib/devices/connected-devices'
import { cn } from '@/lib/utils'

type Props = { open: boolean; onOpenChange: (open: boolean) => void }

export function SignOutConfirmationDialog({ open, onOpenChange }: Props) {
  const { locale } = usePreferences()
  const [confirmed, setConfirmed] = useState(false)
  const [warning, setWarning] = useState(false)


  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) { setConfirmed(false); setWarning(false) }
    onOpenChange(nextOpen)
  }

  const requestSignOut = async () => {
    if (!confirmed) {
      setWarning(false)
      window.setTimeout(() => setWarning(true), 20)
      return
    }
    onOpenChange(false)
    await markCurrentDeviceSignedOut()
    signOutCloud()
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="nafas-signout-dialog">
        <div className="mb-4 flex size-12 items-center justify-center rounded-2xl border border-danger/20 bg-danger/10 text-danger">
          <LogOut className="size-5" />
        </div>
        <DialogTitle className="text-base">
          {locale === 'ar' ? 'هل أنت متأكد أنك تريد الخروج من الحساب؟' : 'Are you sure you want to sign out?'}
        </DialogTitle>
        <DialogDescription>
          {locale === 'ar'
            ? 'ستحتاج إلى إدخال بريدك الإلكتروني ورمز التحقق OTP مرة أخرى لتسجيل الدخول.'
            : 'You will need to enter your email address and OTP verification code again to sign in.'}
        </DialogDescription>

        <button
          type="button"
          aria-pressed={confirmed}
          onClick={() => { setConfirmed(value => !value); setWarning(false) }}
          className="nafas-signout-consent mt-5 flex w-full items-center gap-3 rounded-xl border border-white/10 p-3 text-start"
        >
          <span className={cn('nafas-signout-check flex size-5 shrink-0 items-center justify-center rounded-md border', confirmed && 'is-checked')}>
            {confirmed ? <Check className="size-4" /> : null}
          </span>
          <span className="text-sm">
            {locale === 'ar' ? 'قرأت وأفهم ما سيترتب على تسجيل الخروج.' : 'I have read and understand what signing out means.'}
          </span>
        </button>

        <p id="nafas-signout-consequence" aria-live="polite" className={cn('nafas-signout-warning mt-3 text-xs leading-6 text-muted-foreground', warning && 'is-warning')}>
          {locale === 'ar'
            ? 'لن تتمكن من استخدام الحساب حتى تسجل الدخول مجددًا ببريدك الإلكتروني ورمز التحقق.'
            : 'You will not be able to use this account until you sign in again with your email and verification code.'}
        </p>

        <div className="mt-5 flex gap-3">
          <DialogClose asChild>
            <button type="button" className="nafas-signout-cancel flex-1 rounded-xl border border-white/10 px-4 py-3 text-sm font-semibold">
              {locale === 'ar' ? 'الإلغاء' : 'Cancel'}
            </button>
          </DialogClose>
          <button
            type="button"
            aria-disabled={!confirmed}
            data-disabled={!confirmed}
            aria-describedby="nafas-signout-consequence"
            onClick={requestSignOut}
            className={cn('nafas-signout-confirm flex-1 rounded-xl px-4 py-3 text-sm font-semibold text-white', !confirmed && 'is-disabled')}
          >
            {locale === 'ar' ? 'الخروج' : 'Sign out'}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
