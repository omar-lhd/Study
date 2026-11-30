import type { Metadata } from 'next'
import { ProfileView } from '@/features/profile/profile-view'
import { SectionLinks } from '@/components/shared/section-links'
import { PROFILE_SECTIONS } from '@/config/sections'
import { getServerTranslator } from '@/lib/preferences/server'

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslator()
  return { title: t('nav.profile') }
}

export default function ProfilePage() {
  return <div className="mx-auto max-w-3xl space-y-6"><ProfileView /><SectionLinks basePath="/profile" sections={PROFILE_SECTIONS} /></div>
}
