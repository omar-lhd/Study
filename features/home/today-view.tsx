import { APP_TIME_ZONE } from '@/config/app'
import { LOCALE_META, type MessageKey } from '@/i18n/config'
import { getServerTranslator } from '@/lib/preferences/server'
import { TodayDashboard } from './today-dashboard'

export async function TodayView() {
  const { locale, t } = await getServerTranslator()
  const now = new Date()
  const hour = Number(
    new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: APP_TIME_ZONE }).format(now),
  )
  const greetingKey: MessageKey =
    hour < 12 ? 'home.greeting.morning' : hour < 18 ? 'home.greeting.afternoon' : 'home.greeting.evening'
  const date = new Intl.DateTimeFormat(LOCALE_META[locale].intl, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: APP_TIME_ZONE,
  }).format(now)

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <p className="text-sm font-medium text-primary">{date}</p>
        <h1 className="text-2xl font-bold tracking-tight text-balance sm:text-3xl">{t(greetingKey)}</h1>
        <p className="max-w-prose text-sm text-muted-foreground text-pretty sm:text-base">{t('home.subtitle')}</p>
      </header>
      <TodayDashboard />
    </div>
  )
}
