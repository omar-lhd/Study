import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { SectionPage } from '@/components/shared/section-page'
import { CommunityChallengesView } from '@/features/community/challenges-view'
import { CommunitySocialView } from '@/features/community/social-hub-view'
import { COMMUNITY_SECTIONS } from '@/config/sections'
import { getServerTranslator } from '@/lib/preferences/server'

type Props = { params: Promise<{ section: string }> }

export function generateStaticParams() {
  return COMMUNITY_SECTIONS.map(({ slug }) => ({ section: slug }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { section } = await params
  const def = COMMUNITY_SECTIONS.find((item) => item.slug === section)
  const { t } = await getServerTranslator()
  return { title: def ? t(def.titleKey) : undefined }
}

export default async function CommunitySectionPage({ params }: Props) {
  const { section } = await params
  const def = COMMUNITY_SECTIONS.find((item) => item.slug === section)
  if (!def) notFound()

  if (section === 'challenges') return <CommunityChallengesView />
  if (section === 'friends' || section === 'stories' || section === 'activity' || section === 'help') return <CommunitySocialView section={section} />

  return (
    <SectionPage
      section={def}
      parentHref="/community"
      parentLabelKey="nav.community"
      placeholderKey="community.empty"
    />
  )
}
