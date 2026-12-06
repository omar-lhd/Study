import { DEFAULT_LOCALE, createTranslator, type Locale } from '@/i18n/config'
import { DEFAULT_THEME, type Theme } from './config'

/** Build-time-safe defaults. User preferences are hydrated from first-party cookies on the client. */
export async function getLocale(): Promise<Locale> { return DEFAULT_LOCALE }
export async function getTheme(): Promise<Theme> { return DEFAULT_THEME }
export async function getServerTranslator() {
  const locale = DEFAULT_LOCALE
  return { locale, t: createTranslator(locale) }
}
