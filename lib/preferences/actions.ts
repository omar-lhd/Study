'use client'

import { LOCALE_COOKIE, isLocale, type Locale } from '@/i18n/config'
import { THEME_COOKIE, isTheme, type Theme } from './config'

const ONE_YEAR = 60 * 60 * 24 * 365
function persistPreference(name: string, value: string) {
  if (typeof document === 'undefined') return
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${ONE_YEAR}; SameSite=Lax`
}

/** Client-side cookie persistence works in both the hosted web app and the packaged local runtime. */
export async function setLocaleAction(value: Locale | string) {
  if (!isLocale(value)) return
  persistPreference(LOCALE_COOKIE, value)
  if (typeof window !== 'undefined') window.localStorage.setItem(LOCALE_COOKIE, value)
}
export async function setThemeAction(value: Theme | string) {
  if (!isTheme(value)) return
  persistPreference(THEME_COOKIE, value)
  if (typeof window !== 'undefined') window.localStorage.setItem(THEME_COOKIE, value)
}
