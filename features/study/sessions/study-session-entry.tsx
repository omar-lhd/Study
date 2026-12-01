'use client'

import { LoadingState } from '@/components/ui/states'
import { usePreferences } from '@/components/providers/preferences-provider'
import { SessionRoom } from './session-room'
import { SoloSessionRoom } from './solo-session-room'
import { useSessions } from './use-sessions'

export function StudySessionEntry({ id }: { id: string }) {
  const { locale } = usePreferences()
  const sessions = useSessions()
  if (sessions.status === 'loading') {
    return <LoadingState label={locale === 'ar' ? 'جاري فتح الجلسة' : 'Opening session'} />
  }
  return sessions.sessions.some(session => session.id === id)
    ? <SoloSessionRoom id={id} />
    : <SessionRoom id={id} />
}
