import type { Metadata } from 'next'
import { StudySessionEntry } from '@/features/study/sessions/study-session-entry'
import { getServerTranslator } from '@/lib/preferences/server'

// Preserve the legacy dynamic URL on the hosted Next.js web runtime.
// The local Android export disables ungenerated IDs and uses /study/session?id= instead.
export const dynamicParams = process.env.NAFAS_ANDROID_EXPORT !== '1'
export function generateStaticParams() { return [] }

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslator()
  return { title: t('sessions.room.timer') }
}

export default async function SessionRoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <StudySessionEntry id={id} />
}
