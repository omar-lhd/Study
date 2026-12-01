'use client'

import { Badge } from '@/components/ui/badge'
import { usePreferences, useT } from '@/components/providers/preferences-provider'
import type { SessionStatus } from '@/lib/sessions/types'

const VARIANT = {
  scheduled: 'neutral',
  active: 'success',
  paused: 'warning',
  completed: 'primary',
  canceled: 'neutral',
} as const

export function SessionStatusBadge({ status, due = false }: { status: SessionStatus; due?: boolean }) {
  const t = useT()
  const { locale } = usePreferences()
  if (status === 'canceled') return <Badge variant="neutral">{locale === 'ar' ? 'ملغاة' : 'Canceled'}</Badge>
  if (status === 'scheduled' && due) return <Badge variant="accent">{t('sessions.status.due')}</Badge>
  return <Badge variant={VARIANT[status]}>{t(`sessions.status.${status}`)}</Badge>
}
