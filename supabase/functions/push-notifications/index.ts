import { createClient } from 'npm:@supabase/supabase-js@2.49.1'
import webpush from 'npm:web-push@3.6.7'

const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const dispatchSecret = Deno.env.get('PUSH_DISPATCH_SECRET') ?? ''
const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY') ?? ''
const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY') ?? ''
const vapidSubject = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@example.com'
const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } })

const copy: Record<string, string> = {
  private_message: 'You have a new private message.',
  group_message: 'There is a new message in a study group.',
  story_reaction: 'Someone reacted to your story.',
  study_session_invitation: 'You have a study session invitation.',
  study_session_started: 'A study session has started.',
  study_session_created: 'A new study session is available.',
  study_achievement_earned: 'You earned a new study achievement.',
  study_bond_level_up: 'Your Study Buddy bond reached a new level.',
}

Deno.serve(async request => {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  if (!dispatchSecret || request.headers.get('authorization') !== 'Bearer ' + dispatchSecret) {
    return new Response('Unauthorized', { status: 401 })
  }
  if (!supabaseUrl || !serviceRoleKey || !vapidPublicKey || !vapidPrivateKey) {
    return Response.json({ error: 'Push delivery is not configured' }, { status: 503 })
  }

  let notificationId: string
  try {
    const body = await request.json()
    notificationId = String(body.notification_id ?? '')
    if (!/^[0-9a-f-]{36}$/i.test(notificationId)) throw new Error('invalid id')
  } catch {
    return Response.json({ error: 'notification_id is required' }, { status: 400 })
  }

  const { data: notification, error: notificationError } = await supabase
    .from('in_app_notifications')
    .select('id,recipient_id,notification_type')
    .eq('id', notificationId)
    .maybeSingle()
  if (notificationError || !notification) return Response.json({ error: 'Notification not found' }, { status: 404 })

  const { data: subscriptions, error: subscriptionsError } = await supabase
    .from('push_subscriptions')
    .select('id,endpoint,p256dh,auth')
    .eq('user_id', notification.recipient_id)
  if (subscriptionsError) return Response.json({ error: 'Could not load subscriptions' }, { status: 500 })

  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey)
  const payload = JSON.stringify({
    title: 'Nafas',
    body: copy[notification.notification_type] ?? 'You have a new update. Open Nafas to view it.',
    url: '/notifications',
    notificationId,
  })

  let sent = 0
  let failed = 0
  for (const subscription of subscriptions ?? []) {
    try {
      await webpush.sendNotification({
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth },
      }, payload)
      sent += 1
    } catch (error) {
      const statusCode = (error as { statusCode?: number }).statusCode
      if (statusCode === 404 || statusCode === 410) {
        await supabase.from('push_subscriptions').delete().eq('id', subscription.id)
      } else {
        failed += 1
      }
    }
  }
  return Response.json({ sent, failed })
})
