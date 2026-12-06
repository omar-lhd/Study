'use client'

import { useEffect, useState } from 'react'
import { EmptyState, LoadingState } from '@/components/ui/states'
import { usePreferences } from '@/components/providers/preferences-provider'
import { StudySessionEntry } from './study-session-entry'

/** Static-export-safe session route: dynamic session identifiers are carried in the query string. */
export function StudySessionQueryEntry() {
  const { locale } = usePreferences()
  const [sessionId, setSessionId] = useState<string | null>(null)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSessionId(new URLSearchParams(window.location.search).get('id'))
    }, 0)
    return () => window.clearTimeout(timer)
  }, [])
  if (sessionId === null) return <LoadingState label={locale === 'ar' ? 'جاري فتح الجلسة' : 'Opening session'} />
  if (!sessionId) return <EmptyState title={locale === 'ar' ? 'الجلسة غير محددة' : 'No session selected'} description={locale === 'ar' ? 'ارجع إلى قائمة الجلسات واختر جلسة لفتحها.' : 'Return to your sessions and choose a session to open.'} />
  return <StudySessionEntry id={sessionId} />
}
