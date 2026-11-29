import type { Metadata } from 'next'
import { PlannerWorkspace } from '@/features/planner/planner-workspace'
import { getServerTranslator } from '@/lib/preferences/server'

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslator()
  return { title: t('nav.planner') }
}

export default async function PlannerPage() {
  return <div className="mx-auto max-w-3xl"><PlannerWorkspace /></div>
}
