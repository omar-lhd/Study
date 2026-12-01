import { notFound } from 'next/navigation'

/** Profile subroutes are retired; identity editing lives on /profile. */
export default function ProfileSectionPage(): never {
  notFound()
}
