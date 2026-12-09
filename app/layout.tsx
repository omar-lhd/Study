import type { Metadata, Viewport } from 'next'
import { IBM_Plex_Sans_Arabic, Manrope, Readex_Pro } from 'next/font/google'
import { PreferencesProvider } from '@/components/providers/preferences-provider'
import { Toaster } from '@/components/ui/toaster'
import { DEFAULT_LOCALE, LOCALE_META, createTranslator } from '@/i18n/config'
import { DEFAULT_THEME } from '@/lib/preferences/config'
import './globals.css'
import '@/components/layout/mobile-account-menu.css'

const latin = Manrope({ subsets: ['latin'], weight: ['400', '500', '600', '700', '800'], variable: '--font-latin', display: 'swap' })
const brand = Readex_Pro({ subsets: ['latin', 'arabic'], weight: ['600'], variable: '--font-brand', display: 'swap' })
const arabic = IBM_Plex_Sans_Arabic({ subsets: ['arabic'], weight: ['400', '500', '600', '700'], variable: '--font-arabic', display: 'swap' })

export async function generateMetadata(): Promise<Metadata> {
  const t = createTranslator(DEFAULT_LOCALE)
  return { title: { default: t('app.name'), template: `%s | ${t('app.name')}` }, description: t('home.subtitle'), applicationName: t('app.name') }
}

export const viewport: Viewport = {
  width: 'device-width', initialScale: 1, viewportFit: 'cover',
  themeColor: [{ media: '(prefers-color-scheme: dark)', color: '#111629' }, { media: '(prefers-color-scheme: light)', color: '#F4F3FC' }],
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = DEFAULT_LOCALE
  const theme = DEFAULT_THEME
  const { dir } = LOCALE_META[locale]
  return (
    <html lang={locale} dir={dir} className={`${latin.variable} ${arabic.variable} ${brand.variable}`} suppressHydrationWarning>
      <body className="min-h-dvh antialiased">
        <PreferencesProvider locale={locale} theme={theme}>
          {children}
          <Toaster />
        </PreferencesProvider>
      </body>
    </html>
  )
}
