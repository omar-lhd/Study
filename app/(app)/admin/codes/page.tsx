import { redirect } from 'next/navigation'

// Invitation-code administration is operated through its dedicated standalone app.
export default function InvitationCodeAdminRoute() {
  redirect('/')
}
