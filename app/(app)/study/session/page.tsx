import { Suspense } from 'react'
import { LoadingState } from '@/components/ui/states'
import { StudySessionQueryEntry } from '@/features/study/sessions/study-session-query-entry'

export default function StudySessionQueryPage() {
  return <Suspense fallback={<LoadingState label="Opening session" />}><StudySessionQueryEntry /></Suspense>
}
