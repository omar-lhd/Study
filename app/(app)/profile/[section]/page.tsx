import { notFound } from 'next/navigation'

/** Profile subroutes are retired; identity editing lives on /profile. */
export const dynamicParams = false
export function generateStaticParams() { return [] }
export default function ProfileSectionPage(): never {
  notFound()
}
