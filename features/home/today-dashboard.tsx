'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Activity, ArrowUpRight, BookOpen, CalendarDays, CheckCircle2, Clock3, GraduationCap, ListChecks, Target, Timer, Users, type LucideIcon } from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState, LoadingState } from '@/components/ui/states'
import { usePreferences } from '@/components/providers/preferences-provider'
import { cn } from '@/lib/utils'
import { APP_TIME_ZONE } from '@/config/app'
import { loadAcademicGoals, loadPlanner, type AcademicGoal, type PlannerItem, type AcademicSubject } from '@/lib/planner/service'
import { elapsedMs } from '@/lib/sessions/logic'
import { useSessions } from '@/features/study/sessions/use-sessions'
import { listMySharedSessions } from '@/features/study/sessions/use-sessions'

type SharedRow = { id: string; title: string; status: string; starts_at: string | null }

function dayKey(date: Date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: APP_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}

function startOfWeekKey(date: Date) {
  const key = dayKey(date)
  const [year = 1970, month = 1, day = 1] = key.split('-').map(Number)
  const utc = new Date(Date.UTC(year, month - 1, day, 12))
  utc.setUTCDate(utc.getUTCDate() - ((utc.getUTCDay() + 1) % 7))
  return utc.toISOString().slice(0, 10)
}

function formatMinutes(millis¶»§q«^