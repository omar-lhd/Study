import type { Metadata } from 'next'
import { PageHeader } from '@/components/ui/headers'
import { ProgressionSummary } from '@/features/profile/progression-summary'
import { getServerTranslator } from '@/lib/preferences/server'

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await getServerTranslator()
  return { title: locale === 'ar' ? 'نقاط الخبرة' : 'Experience points' }
}

export default async function XpPage() {
  const { locale } = await getServerTranslator()
  const ar = locale === 'ar'
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader
        title={ar ? 'نقاط الخبرة' : 'Experience points'}
        description={ar ? 'كل نقاطك ومستواك ورتبتك وإنجازاتك وسجل تقدمك في مكان واحد.' : 'Your XP, level, rank, achievements and progression history in one place.'}
      />
      <ProgressionSummary />
    </div>
  )
}
