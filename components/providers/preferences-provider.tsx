'use client'

import { createContext, useContext, useEffect, useMemo, useState, useTransition, type ReactNode } from 'react'
import { toast } from 'sonner'
import { LOCALE_COOKIE, LOCALE_META, createTranslator, isLocale, type Direction, type Locale, type Translate } from '@/i18n/config'
import { setLocaleAction, setThemeAction } from '@/lib/preferences/actions'
import { THEME_COOKIE, isTheme, type Theme } from '@/lib/preferences/config'

interface PreferencesContextValue {
  locale: Locale; dir: Direction; theme: Theme; t: Translate; pending: boolean
  setLocale: (locale: Locale) => void; setTheme: (theme: Theme) => void
}
const PreferencesContext = createContext<PreferencesContextValue | null>(null)
interface Props { locale: Locale; theme: Theme; children: ReactNode }
function readPreference(name: string): string | null {
  if (typeof document === 'undefined') return null
  const entry = document.cookie.split(';').map(part => part.trim()).find(part => part.startsWith(name + '='))
  if (entry) return decodeURIComponent(entry.slice(name.length + 1))
  try { return window.localStorage.getItem(name) } catch { return null }
}

export function PreferencesProvider({ locale: initialLocale, theme: initialTheme, children }: Props) {
  const [locale, setLocaleState] = useState(initialLocale)
  const [theme, setThemeState] = useState(initialTheme)
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const savedLocale = readPreference(LOCALE_COOKIE)
      const savedTheme = readPreference(THEME_COOKIE)
      if (isLocale(savedLocale)) setLocaleState(savedLocale)
      if (isTheme(savedTheme)) setThemeState(savedTheme)
    }, 0)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    const meta = LOCALE_META[locale]
    document.documentElement.lang = locale
    document.documentElement.dir = meta.dir
    document.documentElement.classList.toggle('light', theme === 'light')
  }, [locale, theme])

  const value = useMemo<PreferencesContextValue>(() => {
    const t = createTranslator(locale)
    return {
      locale, dir: LOCALE_META[locale].dir, theme, t, pending,
      setLocale: next => {
        if (next === locale) return
        setLocaleState(next)
        startTransition(async () => {
          await setLocaleAction(next)
          toast.success(createTranslator(next)('common.saved'))
        })
      },
      setTheme: next => {
        if (next === theme) return
        document.documentElement.classList.toggle('light', next === 'light')
        setThemeState(next)
        startTransition(async () => {
          await setThemeAction(next)
          toast.success(t('common.saved'))
        })
      },
    }
  }, [locale, theme, pending])

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>
}

export function usePreferences() {
  const ctx = useContext(PreferencesContext)
  if (!ctx) throw new Error('usePreferences must be used within PreferencesProvider')
  return ctx
}
export function useT() { return usePreferences().t }
