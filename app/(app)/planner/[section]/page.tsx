import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { PlannerWorkspace } from '@/features/planner/planner-workspace'
import { GoalsWorkspace } from '@/features/planner/goals-workspace'
import { CalendarWorkspace } from '@/features/planner/calendar-workspace'
import { WeeklyScheduleWorkspace } from '@/features/planner/weekly-schedule-workspace'
import { PLANNER_SECTIONS } from '@/config/sections'
import { getServerTranslator } from '@/lib/preferences/server'

type Props = { params: Promise<{ section: string }> }

export function generateStaticParams() {
  return PLANNER_SECTIONS.map(({ slug }) => ({ section: slug }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { section } = await params
  const def = PLANNER_SECTIONS.find((item) => item.slug === section)
  const { t } = await getServerTranslator()
  return { title: def ? t(def.titleKey) : undefined }
}

export default async function PlannerSectionPage({ params }: Props) {
  const { section } = await params
  const def = PLANNER_SECTIONS.find((item) => item.slug === section)
  if (!def) notFound()

  if (section === 'goals') return <GoalsWorkspace />
  if (section === 'calendar') return <CalendarWorkspace />
  if (section === 'schedule') return <WeeklyScheduleWorkspace />

  return <PlannerWorkspace section={section} />
}
