import { notFound } from 'next/navigation'

/** Retired community placeholders must not be reachable as completed product routes. */
export default function CommunitySectionPage(): never {
  notFound()
}
