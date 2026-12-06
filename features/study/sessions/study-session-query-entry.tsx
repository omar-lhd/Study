'use client'

import { useSearchParams } from 'next/navigation'
import { EmptyState } from '@/components/ui/states'
import { usePreferences } from '@/components/providers/preferences-provider'
import { StudySessionEntry } from './study-session-entry'

/** Static-export-safe session route: dynamic session identifiers are carried in the query string. */
export function StudySessionQueryEntry() {
  const { locale } = usePreferences()
  const sessionId = useSearchParams().get('id')
  if (!sessionId) return <EmptyState title={locale === 'ar' ? 'الجلسة غير محددة' : 'No session selected'} description={locale === 'ar' ? 'ارجع إلى قائمة الجلسات واختر جلسة لفتحها.' : 'Return to your sessions and choose a session to open.'} />
  return <StudySessionEntry id={sessionId} />
}
