import { redirect } from 'next/navigation'

/** Member discovery and social conversations are provided by the Chats experience. */
export default function CommunityPage(): never {
  redirect('/chats')
}
