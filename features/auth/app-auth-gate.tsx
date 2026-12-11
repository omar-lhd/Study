'use client'

import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { CheckCircle2, KeyRound, ShieldCheck, LogOut, WifiOff } from 'lucide-react'
import { BrandMark } from '@/components/layout/brand'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/field'
import { usePreferences } from '@/components/providers/preferences-provider'
import { cloudRest, getCloudUserMessage, invokeAdminFunction, readCloudSession, requestEmailOtp, verifyEmailOtp, signOutCloud, subscribeCloudSession } from '@/lib/chats/cloud-client'
import { readOfflineSnapshot, writeOfflineSnapshot } from '@/lib/chats/offline-store'
import { OfflineOutboxSync } from './offline-outbox-sync'

type Stage = 'loading' | 'checking' | 'auth' | 'profile' | 'activation' | 'offline' | 'ready'
type Profile = { id: string; display_name: string; username: string | null; bio: string | null }
type Membership = { group_id: string; user_id: string }

function subscribeHydration() { return () => {} }
function getClientHydrated() { return true }
function getServerHydrated() { return false }

export function AppAuthGate({ children }: { children: ReactNode }) {
  const session = useSyncExternalStore(subscribeCloudSession, readCloudSession, () => null)
  const { locale } = usePreferences()
  const ar = locale === 'ar'
  const localeRef = useRef(locale)
  useEffect(() => { localeRef.current = locale }, [locale])
  const hydrated = useSyncExternalStore(subscribeHydration, getClientHydrated, getServerHydrated)
  const [stage, setStage] = useState<Stage>('loading')
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [email, setEmail] = useState('')
  const [otpSent, setOtpSent] = useState(false)
  const [otpCode, setOtpCode] = useState('')
  const [otpExpiresAt, setOtpExpiresAt] = useState<number | null>(null)
  const [otpSecondsLeft, setOtpSecondsLeft] = useState(0)
  const [displayName, setDisplayName] = useState('')
  const [username, setUsername] = useState('')
  const [bio, setBio] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [retryCount, setRetryCount] = useState(0)
  const [activationCode, setActivationCode] = useState('')

  useEffect(() => {
    if (!otpSent || !otpExpiresAt) return
    const updateCountdown = () => setOtpSecondsLeft(Math.max(0, Math.ceil((otpExpiresAt - Date.now()) / 1000)))
    updateCountdown()
    const timer = window.setInterval(updateCountdown, 1000)
    return () => window.clearInterval(timer)
  }, [otpSent, otpExpiresAt])

  const pathname = usePathname()
  const userId = session?.user.id

  /* Auth/session and access checks synchronize React with the external Supabase session. */
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!hydrated) return
    if (!userId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStage('auth')
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setError('')
      return
    }

    let active = true
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStage('checking')
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setError('')
    const loadAccess = async () => {
      try {
        if (!navigator.onLine) {
          const cached = await readOfflineSnapshot<{ approved: boolean; profileReady: boolean; checkedAt: number }>(`auth-access:${userId}`).catch(() => null)
          if (active && cached?.approved && cached.profileReady && Date.now() - cached.checkedAt < 7 * 24 * 60 * 60 * 1000) setStage('ready')
          else if (active) setStage('offline')
          return
        }
        const [profiles, memberships] = await Promise.all([
          cloudRest<Profile[]>(`profiles?select=id,display_name,username,bio&id=eq.${userId}&limit=1`),
          cloudRest<Membership[]>(`group_members?select=group_id,user_id&user_id=eq.${userId}&limit=1`),
        ])
        if (!active) return
        const approved = memberships.length > 0
        if (!approved) {
          void writeOfflineSnapshot('auth-access:' + userId, { approved: false, profileReady: false, checkedAt: Date.now() }).catch(() => {})
          setStage('activation')
          return
        }
        const profile = profiles[0]
        if (!profile || !profile.display_name?.trim() || profile.display_name === 'New member' || !profile.username?.trim()) {
          setDisplayName(profile?.display_name === 'New member' ? '' : profile?.display_name ?? '')
          setUsername(profile?.username ?? '')
          setBio(profile?.bio ?? '')
          setStage('profile')
          return
        }
        void writeOfflineSnapshot(`auth-access:${userId}`, { approved: true, profileReady: true, checkedAt: Date.now() }).catch(() => {})
        setStage('ready')
      } catch (cause) {
        if (!active) return
        if (!navigator.onLine) {
          const cached = await readOfflineSnapshot<{ approved: boolean; profileReady: boolean; checkedAt: number }>(`auth-access:${userId}`).catch(() => null)
          if (cached?.approved && cached.profileReady && Date.now() - cached.checkedAt < 7 * 24 * 60 * 60 * 1000) { setStage('ready'); return }
        }
        const message = cause instanceof Error ? cause.message : ''
        if (/expired|refresh token|invalid jwt/i.test(message)) {
          signOutCloud()
          setStage('auth')
        } else {
          setError(localeRef.current === 'ar' ? 'تعذر التحقق من حالة الحساب. تحقق من اتصال الإنترنت ثم أعد المحاولة.' : 'Could not verify account access. Check your connection and try again.')
          setStage('activation')
        }
      }
    }
    void loadAccess()
    return () => { active = false }
  }, [hydrated, userId, retryCount])
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    const retryWhenOnline = () => setRetryCount(value => value + 1)
    window.addEventListener('online', retryWhenOnline)
    return () => window.removeEventListener('online', retryWhenOnline)
  }, [])

  /* Admin authorization is checked only on the admin route and never blocks normal navigation. */
  useEffect(() => {
    if (!hydrated || !userId || !pathname.startsWith('/admin/codes') || stage !== 'activation') return
    let active = true
    void invokeAdminFunction({ action: 'check_access' })
      .then(() => { if (active) setStage('ready') })
      .catch(() => { /* non-admin remains on the activation gate */ })
    return () => { active = false }
  }, [hydrated, userId, pathname, stage])


  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setStatus('')
    try {
      if (!otpSent) {
        await requestEmailOtp(email, mode === 'signup')
        setOtpSent(true)
        setOtpExpiresAt(Date.now() + 60 * 60 * 1000)
        setOtpCode('')
        setStatus(ar
          ? 'أرسلنا رمز تحقق إلى بريدك الإلكتروني. أدخله هنا لإكمال تسجيل الدخول.'
          : 'We sent a verification code to your email. Enter it here to continue.')
        return
      }

      await verifyEmailOtp(email, otpCode)
      setOtpSent(false)
      setOtpExpiresAt(null)
      setOtpCode('')
      setStatus(ar ? 'تم التحقق من البريد. بنجهز حسابك…' : 'Email verified. Preparing your account…')
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : ''
      if (/user already registered|already registered|email already exists/i.test(message)) {
        setMode('login')
        setOtpSent(false)
        setOtpCode('')
        setStatus(ar
          ? 'البريد ده مسجل بالفعل. اختر تسجيل الدخول واطلب رمزًا جديدًا.'
          : 'This email already has an account. Choose sign in and request a new code.')
      } else if (/signups? not allowed|signup disabled|signups are disabled/i.test(message)) {
        setError(ar ? 'إنشاء الحسابات متوقف مؤقتًا. حاول مرة تانية لاحقًا.' : 'Account creation is temporarily unavailable. Please try again later.')
      } else if (/rate|too many|429|over_request_rate_limit/i.test(message)) {
        setError(ar ? 'محاولات كتير في وقت قصير. استنى شوية وجرب تاني.' : 'Too many attempts in a short time. Please wait and try again.')
      } else if (/expired|invalid.*token|token.*invalid|otp/i.test(message) && otpSent) {
        setError(ar ? 'رمز التحقق غير صحيح أو انتهت صلاحيته. راجعه أو اطلب رمزًا جديدًا.' : 'The verification code is invalid or expired. Check it or request a new code.')
      } else {
        // Preserve the actual Supabase/network failure so signup problems are diagnosable.
        setError(getCloudUserMessage(cause, locale, ar
          ? 'تعذر إكمال العملية. تحقق من اتصال الإنترنت وحاول مرة أخرى.'
          : 'Could not complete the request. Check your connection and try again.'))
      }
    } finally {
      setBusy(false)
    }
  }

  async function resendEmailOtp() {
    setBusy(true)
    setError('')
    setStatus('')
    try {
      await requestEmailOtp(email, mode === 'signup')
      setOtpExpiresAt(Date.now() + 60 * 60 * 1000)
      setStatus(ar ? 'أرسلنا رمز تحقق جديدًا. استخدم أحدث رسالة وصلتك.' : 'A new verification code was sent. Use the latest email.')
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : ''
      setError(/rate|too many|429|over_request_rate_limit/i.test(message)
        ? (ar ? 'طلبات كتير في وقت قصير. استنى شوية قبل إعادة الإرسال.' : 'Too many requests. Wait a little before requesting another code.')
        : getCloudUserMessage(cause, locale, ar ? 'تعذر إرسال رمز جديد. حاول مرة أخرى.' : 'Could not send a new code. Please try again.'))
    } finally {
      setBusy(false)
    }
  }

  async function redeemActivationCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const normalizedCode = activationCode.trim().toUpperCase().replace(/\s+/g, '')
    if (normalizedCode.length < 8 || normalizedCode.length > 80) {
      setError(ar ? 'اكتب كود التفعيل كاملًا (من 8 إلى 80 حرفًا).' : 'Enter the complete activation code (8–80 characters).')
      return
    }
    if (!session) {
      setError(ar ? 'سجّل الدخول أولًا لتفعيل عضويتك.' : 'Sign in first to activate your membership.')
      return
    }

    setBusy(true)
    setError('')
    setStatus('')
    try {
      // The existing authenticated SECURITY DEFINER RPC performs the SHA-256
      // lookup, row lock, expiry/revocation checks and single-use membership
      // insert atomically. Never read plaintext codes from admin-only tables.
      await cloudRest<string>('rpc/redeem_invite', {
        method: 'POST',
        body: JSON.stringify({ p_code: normalizedCode }),
      })
      setActivationCode('')
      setStatus(ar ? 'تم تفعيل الكود بنجاح. بنراجع عضويتك دلوقتي…' : 'Code redeemed successfully. Verifying your membership…')
      setStage('checking')
      setRetryCount(value => value + 1)
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : ''
      if (/already a group member/i.test(message)) {
        setStatus(ar ? 'عضويتك موجودة بالفعل. بنحدّث حالة الدخول…' : 'You are already a member. Refreshing access…')
        setStage('checking')
        setRetryCount(value => value + 1)
      } else if (/already used|redeemed/i.test(message)) {
        setError(ar ? 'الكود ده اتستخدم قبل كده. استخدم كود تفعيل جديد.' : 'This code has already been used. Use a new activation code.')
      } else if (/expired/i.test(message)) {
        setError(ar ? 'صلاحية الكود انتهت. اطلب كودًا جديدًا من مسؤول المجتمع.' : 'This code has expired. Ask a community administrator for a new one.')
      } else if (/revoked/i.test(message)) {
        setError(ar ? 'الكود ده اتلغى ومش ممكن تفعّله.' : 'This code has been revoked and cannot be activated.')
      } else if (/invalid invitation code|invalid.*code/i.test(message)) {
        setError(ar ? 'الكود غير صحيح. راجع الحروف والأرقام وحاول مرة تانية.' : 'That code is not valid. Check the letters and numbers, then try again.')
      } else if (/authentication required|invalid jwt|expired.*token|sign in/i.test(message)) {
        setError(ar ? 'جلسة تسجيل الدخول انتهت. سجّل الدخول مرة تانية.' : 'Your sign-in session expired. Please sign in again.')
      } else {
        setError(/network|fetch|timeout|connection/i.test(message)
          ? (ar ? 'تعذر الاتصال. تحقق من الإنترنت وحاول تاني.' : 'Could not connect. Check your internet connection and try again.')
          : (ar ? 'تعذر التحقق من الكود. راجع الكود وحاول تاني.' : 'Could not verify this code. Check it and try again.'))
      }
    } finally {
      setBusy(false)
    }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const cleanName = displayName.trim()
    const cleanUsername = username.trim().replace(/^@/, '').toLowerCase()
    if (cleanName.length < 2 || !/^[a-zA-Z0-9_]{3,24}$/.test(cleanUsername)) {
      setError(ar ? 'اكتب اسم ظاهر من حرفين على الأقل وUsername من 3 إلى 24 حرف/رقم أو _.' : 'Enter a display name (at least 2 characters) and a username of 3–24 letters, numbers or underscores.')
      return
    }
    if (!session) return
    setBusy(true); setError('')
    try {
      await cloudRest('profiles?on_conflict=id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({ id: session.user.id, display_name: cleanName, username: cleanUsername, bio: bio.trim() }),
      })
      setDisplayName(cleanName); setUsername(cleanUsername)
      setStage('checking')
      const memberships = await cloudRest<Membership[]>(`group_members?select=group_id,user_id&user_id=eq.${session.user.id}&limit=1`)
      const approved = memberships.length > 0
      void writeOfflineSnapshot(`auth-access:${session.user.id}`, { approved, profileReady: true, checkedAt: Date.now() }).catch(() => {})
      setStage(approved ? 'ready' : 'activation')
    } catch (cause) {
      setStage('profile')
      const message = cause instanceof Error ? cause.message : ''
      setError(/unique|duplicate/i.test(message)
        ? (ar ? 'اسم المستخدم ده مستخدم بالفعل. اختار اسم تاني.' : 'That username is already taken. Choose another.')
        : (ar ? 'حصلت مشكلة مؤقتة في حفظ الملف الشخصي. حاول مرة تانية.' : 'A temporary issue prevented saving your profile. Please try again.'))
    } finally { setBusy(false) }
  }

  const signOut = () => { signOutCloud(); setOtpSent(false); setOtpCode(''); setStage('auth') }

  if (!hydrated || stage === 'loading' || stage === 'checking') {
    return <div className="flex min-h-dvh items-center justify-center bg-background p-6"><div className="flex items-center gap-3 text-muted-foreground"><BrandMark className="animate-pulse" /><span>{ar ? 'بنجهز Nafas…' : 'Preparing Nafas…'}</span></div></div>
  }

  if (stage === 'ready') return <><OfflineOutboxSync />{children}</>
  if (stage === 'offline') return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-6 py-10">
      <section className="w-full max-w-md rounded-[2rem] border border-border bg-card p-7 text-center shadow-panel sm:p-9">
        <div className="mx-auto mb-5 grid size-14 place-items-center rounded-2xl bg-amber-500/10 text-amber-300"><WifiOff className="size-7"/></div>
        <h1 className="text-xl font-bold">{ar ? 'لا يوجد اتصال بالإنترنت' : 'You are offline'}</h1>
        <p className="mt-3 text-sm leading-7 text-muted-foreground">{ar ? 'لم نجد بيانات دخول محفوظة على هذا الجهاز. اتصل بالإنترنت وسنستكمل التحقق تلقائيًا.' : 'No approved offline session is saved on this device. Reconnect and we will resume verification automatically.'}</p>
        <Button type="button" className="mt-6 w-full" variant="outline" onClick={() => setRetryCount(value => value + 1)}>{ar ? 'إعادة المحاولة' : 'Try again'}</Button>
      </section>
    </main>
  )

  return (
    <main className="flex min-h-dvh items-stretch justify-center bg-background px-0 py-0 sm:items-center sm:px-4 sm:py-8">
      <section className="flex min-h-dvh w-full flex-col justify-center bg-card px-6 py-[max(2rem,env(safe-area-inset-top))] shadow-panel sm:min-h-0 sm:max-w-md sm:rounded-[2rem] sm:border sm:border-border sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <BrandMark className="size-14 rounded-2xl" />
          <div><p className="text-xs font-semibold tracking-[0.18em] text-primary" >NAFAS</p><h1 className="text-2xl font-bold">{ar ? 'نَفَس' : 'Nafas'}</h1></div>
        </div>

        {stage === 'auth' ? <>
          <h2 className="text-xl font-bold">{mode === 'signup' ? (ar ? 'إنشاء حساب جديد' : 'Create your account') : (ar ? 'أهلاً بعودتك' : 'Welcome back')}</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{otpSent
            ? (ar ? 'أدخل رمز التحقق المرسل إلى بريدك الإلكتروني. استخدم أحدث رسالة إذا طلبت رمزًا جديدًا.' : 'Enter the verification code sent to your email. Use the latest email if you requested another code.')
            : (ar ? 'اكتب بريدك الإلكتروني وسنرسل لك رمز تحقق. الحسابات الجديدة تحتاج تأكيد البريد ثم كود تفعيل المجتمع.' : 'Enter your email and we’ll send a verification code. New accounts must verify their email and then activate community membership.')}</p>
          {!otpSent ? <div className="mt-5 grid grid-cols-2 rounded-xl bg-secondary/60 p-1">
            <button type="button" onClick={() => { setMode('login'); setError(''); setStatus('') }} className={mode === 'login' ? 'rounded-lg bg-card px-3 py-2 text-sm font-semibold shadow-sm' : 'rounded-lg px-3 py-2 text-sm text-muted-foreground'}>{ar ? 'تسجيل دخول' : 'Sign in'}</button>
            <button type="button" onClick={() => { setMode('signup'); setError(''); setStatus('') }} className={mode === 'signup' ? 'rounded-lg bg-card px-3 py-2 text-sm font-semibold shadow-sm' : 'rounded-lg px-3 py-2 text-sm text-muted-foreground'}>{ar ? 'إنشاء حساب' : 'Create account'}</button>
          </div> : null}
          <form onSubmit={submitAuth} className="mt-5 grid gap-3">
            <div className="grid gap-1.5"><Label htmlFor="study-auth-email">{ar ? 'البريد الإلكتروني' : 'Email address'}</Label><Input id="study-auth-email" type="email" autoComplete="email" dir="ltr" value={email} onChange={event => setEmail(event.target.value)} required placeholder="you@example.com" disabled={otpSent}/></div>
            {otpSent ? <div className="grid gap-1.5"><Label htmlFor="study-auth-otp">{ar ? 'رمز التحقق' : 'Verification code'}</Label><Input id="study-auth-otp" type="text" inputMode="numeric" autoComplete="one-time-code" dir="ltr" value={otpCode} onChange={event => setOtpCode(event.target.value.trim().slice(0, 8))} required minLength={6} maxLength={8} placeholder="123456" disabled={busy} className="h-12 text-center font-mono text-lg tracking-[0.3em]"/></div> : null}
            <Button type="submit" className="mt-1 w-full rounded-xl" disabled={busy || !email.trim() || (otpSent && (otpCode.trim().length < 6 || otpSecondsLeft === 0))}><KeyRound data-icon="inline-start"/>{busy ? (ar ? 'جاري التحقق…' : 'Verifying…') : otpSent ? (ar ? 'تأكيد الرمز' : 'Verify code') : mode === 'signup' ? (ar ? 'إرسال رمز التسجيل' : 'Send sign-up code') : (ar ? 'إرسال رمز الدخول' : 'Send sign-in code')}</Button>
          </form>
          {otpSent ? <div className="mt-3 grid gap-3 text-sm">
            <p role="timer" aria-live="off" className={`rounded-xl px-3 py-2 text-center text-xs tabular-nums ${otpSecondsLeft === 0 ? 'bg-danger/10 text-danger' : 'bg-secondary/70 text-muted-foreground'}`}>{otpSecondsLeft > 0 ? (ar ? `تنتهي صلاحية الرمز خلال ${Math.floor(otpSecondsLeft / 60)}:${String(otpSecondsLeft % 60).padStart(2, '0')}` : `Code expires in ${Math.floor(otpSecondsLeft / 60)}:${String(otpSecondsLeft % 60).padStart(2, '0')}`) : (ar ? 'انتهت صلاحية الرمز. اطلب رمزًا جديدًا.' : 'This code has expired. Request a new one.')}</p>
            <div className="flex items-center justify-between gap-3">
            <button type="button" className="text-primary hover:underline" onClick={() => void resendEmailOtp()} disabled={busy}>{ar ? 'إعادة إرسال الرمز' : 'Resend code'}</button>
            <button type="button" className="text-muted-foreground hover:underline" onClick={() => { setOtpSent(false); setOtpExpiresAt(null); setOtpCode(''); setError(''); setStatus('') }} disabled={busy}>{ar ? 'تغيير البريد' : 'Change email'}</button>
            </div>
          </div> : null}
        </> : null}

        {stage === 'profile' ? <>
          <h2 className="text-xl font-bold">{ar ? 'جهّز ملفك الشخصي' : 'Set up your profile'}</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{ar ? 'دي البيانات اللي هتظهر لأعضاء المجتمع لما تنضم.' : 'These are the details other community members will see after you are approved.'}</p>
          <form onSubmit={saveProfile} className="mt-5 grid gap-3">
            <div className="grid gap-1.5"><Label htmlFor="study-display-name">{ar ? 'الاسم الظاهر' : 'Display name'}</Label><Input id="study-display-name" value={displayName} onChange={event => setDisplayName(event.target.value)} required minLength={2} maxLength={80}/></div>
            <div className="grid gap-1.5"><Label htmlFor="study-username">{ar ? 'اسم المستخدم (Username)' : 'Username'}</Label><Input id="study-username" dir="ltr" value={username} onChange={event => setUsername(event.target.value.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 24))} required minLength={3} maxLength={24} placeholder="your_username"/></div>
            <div className="grid gap-1.5"><Label htmlFor="study-bio">{ar ? 'نبذة (اختياري)' : 'Bio (optional)'}</Label><Input id="study-bio" value={bio} onChange={event => setBio(event.target.value)} maxLength={160}/></div>
            <Button type="submit" className="mt-1 w-full rounded-xl" disabled={busy || displayName.trim().length < 2 || username.trim().length < 3}>{busy ? (ar ? 'جاري الحفظ…' : 'Saving…') : (ar ? 'حفظ ومتابعة' : 'Save and continue')}</Button>
          </form>
        </> : null}

        {stage === 'activation' ? <>
          <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-primary/12 text-primary"><ShieldCheck className="size-6"/></div>
          <h2 className="text-xl font-bold">{ar ? 'أهلًا بيك في Nafas' : 'Welcome to Nafas'}</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{ar ? 'حسابك جاهز. أدخل كود التفعيل اللي اتولد من تطبيق Code Generator عشان تنضم للمجموعة وتفتح المجتمع والمحادثات.' : 'Your account is ready. Enter the activation code generated by Code Generator to join your study group and unlock the community and chats.'}</p>
          <form onSubmit={redeemActivationCode} className="mt-5 grid gap-3 rounded-2xl border border-primary/25 bg-primary/5 p-4">
            <div className="grid gap-1.5">
              <Label htmlFor="study-activation-code">{ar ? 'كود التفعيل' : 'Activation code'}</Label>
              <Input
                id="study-activation-code"
                value={activationCode}
                onChange={event => setActivationCode(event.target.value.toUpperCase())}
                placeholder={ar ? 'الصق كود التفعيل هنا' : 'Paste your activation code here'}
                dir="ltr"
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                maxLength={80}
                disabled={busy}
                className="h-12 text-center font-mono text-base font-semibold tracking-[0.12em]"
                aria-describedby="study-activation-help"
                required
              />
              <p id="study-activation-help" className="text-xs leading-5 text-muted-foreground">{ar ? 'الكود صالح للاستخدام مرة واحدة، وبيتم التحقق منه مباشرة وبشكل آمن.' : 'Codes are single-use and validated securely against the activation system.'}</p>
            </div>
            <Button type="submit" className="w-full rounded-xl" disabled={busy || activationCode.trim().length < 8}>
              <KeyRound data-icon="inline-start"/>
              {busy ? (ar ? 'جاري تفعيل العضوية…' : 'Activating membership…') : (ar ? 'تفعيل والانضمام' : 'Activate and join')}
            </Button>
          </form>
          <Button type="button" variant="outline" className="mt-3 w-full rounded-xl" onClick={() => { setError(''); setRetryCount(value => value + 1) }} disabled={busy}>
            {ar ? 'إعادة التحقق من العضوية' : 'Refresh membership status'}
          </Button>
        </> : null}

        {status ? <p role="status" className="mt-4 rounded-xl bg-primary/10 p-3 text-sm text-muted-foreground">{status}</p> : null}
        {error ? <p role="alert" className="mt-4 rounded-xl bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}

        {stage === 'activation' || stage === 'profile' ? <Button type="button" variant="outline" className="mt-4 w-full rounded-xl" onClick={signOut}><LogOut data-icon="inline-start"/>{ar ? 'تسجيل خروج' : 'Sign out'}</Button> : null}
        
        <div className="mt-6 flex items-center justify-center gap-2 text-xs text-muted-foreground"><CheckCircle2 className="size-3.5 text-primary"/>{ar ? 'بريدك وبياناتك محفوظة على حسابك' : 'Your account data is saved securely to your account'}</div>
      </section>
    </main>
  )
}
