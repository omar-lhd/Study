export interface CloudAuthSession {
  access_token: string
  refresh_token: string
  expires_at: number
  user: { id: string; email?: string }
}

const STORAGE_KEY = 'psc:supabase-auth:v1'
const SESSION_EVENT = 'psc:supabase-auth-change'
let cachedRaw: string | null | undefined
let cachedSession: CloudAuthSession | null = null

function config() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '')
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) throw new Error('Supabase public environment variables are not configured')
  return { url, key }
}

export function readCloudSession(): CloudAuthSession | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (raw === cachedRaw) return cachedSession
    cachedRaw = raw
    if (!raw) { cachedSession = null; return null }
    const session = JSON.parse(raw) as CloudAuthSession
    cachedSession = session.access_token && session.refresh_token && session.user?.id ? session : null
    return cachedSession
  } catch {
    cachedRaw = null
    cachedSession = null
    return null
  }
}

function writeCloudSession(session: CloudAuthSession | null) {
  if (typeof window === 'undefined') return
  if (session) {
    const raw = JSON.stringify(session)
    window.localStorage.setItem(STORAGE_KEY, raw)
    cachedRaw = raw
    cachedSession = session
  } else {
    window.localStorage.removeItem(STORAGE_KEY)
    cachedRaw = null
    cachedSession = null
  }
  window.dispatchEvent(new Event(SESSION_EVENT))
}

export function subscribeCloudSession(listener: () => void) {
  if (typeof window === 'undefined') return () => {}
  window.addEventListener(SESSION_EVENT, listener)
  window.addEventListener('storage', listener)
  return () => {
    window.removeEventListener(SESSION_EVENT, listener)
    window.removeEventListener('storage', listener)
  }
}

async function authRequest(path: string, body: Record<string, unknown>) {
  const { url, key } = config()
  const response = await fetch(`${url}/auth/v1/${path}`, {
    method: 'POST',
    headers: { apikey: key, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const message = data.message ?? data.msg ?? data.error_description
    throw new Error(typeof message === 'string' ? message : 'Authentication request failed')
  }
  return data
}



type AuthResponse = { access_token?: string; refresh_token?: string; expires_at?: number; expires_in?: number; user?: { id: string; email?: string; identities?: Array<{ id?: string; provider?: string }> } }

function sessionFromAuthResponse(data: AuthResponse): CloudAuthSession {
  if (!data.access_token || !data.refresh_token || !data.user?.id) {
    throw new Error('Supabase did not return an active session. Your email may still need confirmation; open the confirmation link and sign in again.')
  }
  const session: CloudAuthSession = {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: typeof data.expires_at === 'number' ? data.expires_at : Math.floor(Date.now() / 1000) + Number(data.expires_in ?? 3600),
    user: data.user,
  }
  writeCloudSession(session)
  return session
}

export async function completeEmailConfirmationFromUrl(): Promise<CloudAuthSession> {
  if (typeof window === 'undefined') throw new Error('Email confirmation is only available in a browser')
  const fragment = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  const query = new URLSearchParams(window.location.search)
  const authError = fragment.get('error_description') ?? query.get('error_description') ?? fragment.get('error') ?? query.get('error')
  if (authError) throw new Error(decodeURIComponent(authError.replace(/\+/g, ' ')))

  const accessToken = fragment.get('access_token') ?? query.get('access_token')
  const refreshToken = fragment.get('refresh_token') ?? query.get('refresh_token')
  if (!accessToken || !refreshToken) {
    throw new Error('Confirmation link is missing its session. Open the latest confirmation email and try again.')
  }

  const { url, key } = config()
  const response = await fetch(`${url}/auth/v1/user`, {
    headers: { apikey: key, Authorization: `Bearer ${accessToken}` },
  })
  const user = await response.json().catch(() => ({}))
  if (!response.ok || !user?.id) throw new Error('Email confirmed, but the session could not be loaded. Please sign in with your email and password.')

  const expiresIn = Number(fragment.get('expires_in') ?? query.get('expires_in') ?? 3600)
  const expiresAt = Number(fragment.get('expires_at') ?? query.get('expires_at') ?? Math.floor(Date.now() / 1000) + expiresIn)
  const session: CloudAuthSession = { access_token: accessToken, refresh_token: refreshToken, expires_at: expiresAt, user }
  writeCloudSession(session)
  window.history.replaceState({}, document.title, window.location.pathname)
  return session
}

export async function signInWithPassword(email: string, password: string): Promise<CloudAuthSession> {
  const data = await authRequest('token?grant_type=password', { email: email.trim().toLowerCase(), password })
  return sessionFromAuthResponse(data)
}

export async function requestEmailOtp(email: string, createUser = false) {
  // Supabase uses the configured Site URL (often localhost in development) unless
  // redirect_to is supplied. Bind the email link to the exact app origin in use,
  // including the deployed Vercel preview domain.
  const isCapacitorLocalOrigin = typeof window !== 'undefined' && window.location.hostname === 'localhost'
  const redirectTo = typeof window !== 'undefined' && !isCapacitorLocalOrigin ? window.location.origin : undefined
  const redirectQuery = redirectTo ? `?redirect_to=${encodeURIComponent(redirectTo)}` : ''
  await authRequest(`otp${redirectQuery}`, { email: email.trim().toLowerCase(), create_user: createUser })
}

export async function verifyEmailOtp(email: string, token: string): Promise<CloudAuthSession> {
  const data = await authRequest('verify', { email: email.trim().toLowerCase(), token: token.trim(), type: 'email' })
  if (!data.access_token || !data.refresh_token || !data.user?.id) {
    throw new Error('Supabase did not return a valid session')
  }
  const session: CloudAuthSession = {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: typeof data.expires_at === 'number' ? data.expires_at : Math.floor(Date.now() / 1000) + Number(data.expires_in ?? 3600),
    user: data.user,
  }
  writeCloudSession(session)
  return session
}

export function signOutCloud() {
  const session = readCloudSession()
  if (session) {
    const { url, key } = config()
    void fetch(`${url}/auth/v1/logout?scope=local`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${session.access_token}` },
    }).catch(() => {})
  }
  writeCloudSession(null)
}

export async function getValidCloudSession(): Promise<CloudAuthSession> { return getValidSession() }

let refreshInFlight: Promise<CloudAuthSession> | null = null

async function getValidSession(): Promise<CloudAuthSession> {
  const current = readCloudSession()
  if (!current) throw new Error('Sign in with your approved community email first')
  if (typeof navigator !== 'undefined' && !navigator.onLine) return current
  if (current.expires_at > Math.floor(Date.now() / 1000) + 600) return current

  // Refresh tokens rotate on every successful exchange. Serialize refreshes in
  // this runtime so concurrent REST, Storage and Realtime requests cannot race
  // each other with the same single-use refresh token.
  if (refreshInFlight) return refreshInFlight

  const refreshToken = current.refresh_token
  const pending = (async (): Promise<CloudAuthSession> => {
    const { url, key } = config()
    const response = await fetch(`${url}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: { apikey: key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: refreshToken }),
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok || !data.access_token || !data.refresh_token) {
      const latest = readCloudSession()
      // Another tab may have completed the rotation while this request was in
      // flight. Keep that newer session instead of signing the user out.
      if (latest?.user.id === current.user.id && latest.refresh_token !== refreshToken) return latest
      if (latest?.refresh_token === refreshToken) writeCloudSession(null)
      throw new Error('Your sign-in expired. Please sign in again.')
    }

    const latest = readCloudSession()
    if (!latest || latest.user.id !== current.user.id) {
      throw new Error('Your sign-in changed while the session was refreshing. Please sign in again.')
    }
    if (latest.refresh_token !== refreshToken) return latest

    const refreshed: CloudAuthSession = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: typeof data.expires_at === 'number' ? data.expires_at : Math.floor(Date.now() / 1000) + Number(data.expires_in ?? 3600),
      user: data.user ?? current.user,
    }
    writeCloudSession(refreshed)
    return refreshed
  })()

  refreshInFlight = pending
  try {
    return await pending
  } finally {
    if (refreshInFlight === pending) refreshInFlight = null
  }
}



/** Convert transport and platform failures into language ordinary app users understand. */
export function getCloudUserMessage(cause: unknown, locale: 'ar' | 'en', fallback?: string): string {
  const raw = cause instanceof Error ? cause.message : ''
  const message = raw.toLowerCase()
  const offline = typeof navigator !== 'undefined' && !navigator.onLine
  if (offline || cause instanceof TypeError || /failed to fetch|network error|network request failed|connection (?:lost|failed|reset)|timed? ?out|offline|load failed/.test(message)) {
    return locale === 'ar' ? 'لا يوجد اتصال بالإنترنت حاليًا. تحقق من الاتصال وسنحاول المزامنة تلقائيًا.' : 'You are offline. Check your connection and we will retry automatically.'
  }
  if (/invalid jwt|expired token|session.*expired|sign in again|unauthorized/.test(message)) {
    return locale === 'ar' ? 'انتهت جلسة الدخول. سجّل الدخول مرة أخرى للمتابعة.' : 'Your session has expired. Sign in again to continue.'
  }
  if (/permission denied|row-level security|not authorized|forbidden|\b403\b/.test(message)) {
    return locale === 'ar' ? 'ليست لديك صلاحية لتنفيذ هذا الإجراء.' : 'You do not have permission to do that.'
  }
  if (/\b404\b|not found|does not exist|pgrst116/.test(message)) {
    return locale === 'ar' ? 'المحتوى ده لم يعد متاحًا. حدّث الصفحة وحاول مرة أخرى.' : 'This content is no longer available. Refresh and try again.'
  }
  if (/\b429\b|too many|rate limit/.test(message)) {
    return locale === 'ar' ? 'طلبات كثيرة في وقت قصير. انتظر قليلًا ثم حاول مرة أخرى.' : 'Too many requests. Wait a moment and try again.'
  }
  if (/\b5\d\d\b|internal server error|service unavailable|bad gateway|gateway timeout/.test(message)) {
    return locale === 'ar' ? 'الخدمة مشغولة مؤقتًا. بياناتك محفوظة، حاول مرة أخرى بعد قليل.' : 'The service is temporarily busy. Your data is safe; try again shortly.'
  }
  const safe = raw.replace(/https?:\/\/\S+/g, '').replace(/[\r\n]+/g, ' ').trim().slice(0, 180)
  return safe || fallback || (locale === 'ar' ? 'حصلت مشكلة مؤقتة. حاول مرة أخرى.' : 'Something went wrong. Please try again.')
}

export async function parseCloudResponse<T>(response: Response): Promise<T> {
  if (response.status === 204 || response.status === 205) return undefined as T
  const body = await response.text()
  if (!body.trim()) return undefined as T
  return JSON.parse(body) as T
}

export function resolveStorageSignedUrl(signedUrl: string, projectUrl: string): string {
  if (/^https?:\/\//i.test(signedUrl)) return signedUrl
  const path = signedUrl.replace(/^\/+/, '')
  const base = path.startsWith('storage/v1/') ? `${projectUrl}/` : `${projectUrl}/storage/v1/`
  return new URL(path, base).toString()
}

export async function cloudRest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { url, key } = config()
  const session = await getValidSession()
  const headers = new Headers(init.headers)
  headers.set('apikey', key)
  headers.set('Authorization', `Bearer ${session.access_token}`)
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  const response = await fetch(`${url}/rest/v1/${path}`, { ...init, headers })
  if (!response.ok) {
    const data = await response.json().catch(() => ({}))
    const message = data.message ?? data.details ?? data.hint
    // Never leak gateway/PostgREST internals into a consumer-facing screen.
    if (response.status === 401) throw new Error('Your sign-in session expired. Please sign in again.')
    if (response.status === 403) throw new Error('You do not have permission to complete this action.')
    if (response.status === 404) throw new Error('This content is no longer available. Refresh and try again.')
    if (response.status === 429) throw new Error('Too many requests. Please wait a moment and try again.')
    if (response.status >= 500) throw new Error('The service is temporarily unavailable. Please try again shortly.')
    throw new Error(typeof message === 'string' ? message : 'Could not complete the request. Please try again.')
  }
  return parseCloudResponse<T>(response)
}

function storageContentType(file: Blob): string {
  return file.type.split(';', 1)[0]?.trim().toLowerCase() || 'application/octet-stream'
}

export async function cloudStorageUpload(storagePath: string, file: Blob): Promise<void> {
  const { url, key } = config()
  const session = await getValidSession()
  const encodedPath = storagePath.split('/').map(encodeURIComponent).join('/')
  const response = await fetch(`${url}/storage/v1/object/chat-media/${encodedPath}`, {
    method: 'POST',
    headers: {
      apikey: key,
      Authorization: `Bearer ${session.access_token}`,
      'Content-Type': storageContentType(file),
      'x-upsert': 'false',
    },
    body: file,
  })
  if (!response.ok) {
    const data = await response.json().catch(() => ({}))
    const message = data.message ?? data.error ?? data.error_description
    throw new Error(typeof message === 'string' ? message : `Attachment upload failed (${response.status})`)
  }
}

export async function cloudStorageUploadWithProgress(
  storagePath: string,
  file: Blob,
  onProgress: (percent: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  const { url, key } = config()
  const session = await getValidSession()
  const encodedPath = storagePath.split('/').map(encodeURIComponent).join('/')

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    const abort = () => xhr.abort()

    if (signal?.aborted) {
      reject(new DOMException('Attachment upload cancelled', 'AbortError'))
      return
    }

    xhr.upload.onprogress = event => {
      if (event.lengthComputable) onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)))
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100)
        resolve()
        return
      }
      let data: Record<string, unknown> = {}
      try { data = JSON.parse(xhr.responseText) as Record<string, unknown> } catch { /* use status fallback */ }
      const message = typeof data.message === 'string' ? data.message : typeof data.error === 'string' ? data.error : `Attachment upload failed (${xhr.status})`
      reject(new Error(message))
    }
    xhr.onerror = () => reject(new Error('Attachment upload failed due to a network error'))
    xhr.onabort = () => reject(new DOMException('Attachment upload cancelled', 'AbortError'))
    signal?.addEventListener('abort', abort, { once: true })
    xhr.onloadend = () => signal?.removeEventListener('abort', abort)
    xhr.open('POST', `${url}/storage/v1/object/chat-media/${encodedPath}`)
    xhr.setRequestHeader('apikey', key)
    xhr.setRequestHeader('Authorization', `Bearer ${session.access_token}`)
    xhr.setRequestHeader('Content-Type', storageContentType(file))
    xhr.setRequestHeader('x-upsert', 'false')
    xhr.send(file)
  })
}

export async function cloudStorageSignedUrls(storagePaths: string[], expiresIn = 3600): Promise<Record<string, string>> {
  const paths = [...new Set(storagePaths.filter(Boolean))]
  if (!paths.length) return {}
  const { url, key } = config()
  const session = await getValidSession()
  const response = await fetch(`${url}/storage/v1/object/sign/chat-media`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ paths, expiresIn }),
  })
  const payload = await response.json().catch(() => null)
  const data = Array.isArray(payload) ? payload : payload && Array.isArray(payload.data) ? payload.data : null
  if (!response.ok || !data) {
    const message = payload && typeof payload.message === 'string' ? payload.message : `Could not create attachment links (${response.status})`
    throw new Error(message)
  }
  const signed: Record<string, string> = {}
  for (const item of data as Array<{ path?: string; signedURL?: string }>) {
    if (!item.path || !item.signedURL) continue
    const path = item.path.split('/').filter(Boolean).join('/')
    signed[path] = resolveStorageSignedUrl(item.signedURL, url)
  }
  return signed
}

export async function cloudStorageSignedUrl(storagePath: string, expiresIn = 3600): Promise<string> {
  const { url, key } = config()
  const session = await getValidSession()
  const encodedPath = storagePath.split('/').map(encodeURIComponent).join('/')
  const response = await fetch(`${url}/storage/v1/object/sign/chat-media/${encodedPath}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ expiresIn }),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok || typeof data.signedURL !== 'string') {
    const message = data.message ?? data.error
    throw new Error(typeof message === 'string' ? message : `Could not create attachment link (${response.status})`)
  }
  return resolveStorageSignedUrl(data.signedURL, url)
}

export async function cloudStorageRemove(storagePath: string): Promise<void> {
  const { url, key } = config()
  const session = await getValidSession()
  const encodedPath = storagePath.split('/').map(encodeURIComponent).join('/')
  const response = await fetch(`${url}/storage/v1/object/chat-media/${encodedPath}`, {
    method: 'DELETE',
    headers: { apikey: key, Authorization: `Bearer ${session.access_token}` },
  })
  if (!response.ok && response.status !== 404) throw new Error(`Could not remove attachment (${response.status})`)
}

export interface ConversationRealtimeCallbacks {
  onMessage?: () => void
  onTyping?: (userId: string, typing: boolean) => void
  onPresence?: (userIds: string[]) => void
  onStatus?: (connected: boolean) => void
}

export function subscribeConversationRealtime(conversationId: string, callbacks: ConversationRealtimeCallbacks) {
  let closed = false
  let socket: WebSocket | null = null
  let joinRef: string | null = null
  let refCounter = 0
  let reconnectAttempts = 0
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null
  let tokenTimer: ReturnType<typeof setInterval> | null = null
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null
  const topicName = `conversation:${conversationId}`
  const protocolTopic = `realtime:${topicName}`
  const presence = new Map<string, unknown>()

  function nextRef() { refCounter += 1; return String(refCounter) }

  function sendFrame(event: string, payload: Record<string, unknown>, topic = protocolTopic, refJoin = joinRef) {
    if (!socket || socket.readyState !== WebSocket.OPEN) return
    socket.send(JSON.stringify([refJoin, nextRef(), topic, event, payload]))
  }

  function publishPresence() {
    callbacks.onPresence?.([...presence.keys()])
  }

  async function connect() {
    if (closed) return
    try {
      const session = await getValidSession()
      if (closed) return
      const { url, key } = config()
      const wsBase = url.replace(/^https:/, 'wss:').replace(/^http:/, 'ws:')
      const wsUrl = new URL(`${wsBase}/realtime/v1/websocket`)
      wsUrl.searchParams.set('apikey', key)
      wsUrl.searchParams.set('vsn', '2.0.0')
      socket = new WebSocket(wsUrl.toString())

      socket.onopen = () => {
        if (closed || !socket) return
        reconnectAttempts = 0
        joinRef = nextRef()
        socket.send(JSON.stringify([joinRef, joinRef, protocolTopic, 'phx_join', {
          config: {
            broadcast: { ack: false, self: false },
            presence: { enabled: true, key: session.user.id },
            postgres_changes: [{ event: '*', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` }],
            private: true,
          },
          access_token: session.access_token,
        }]))
      }

      socket.onmessage = event => {
        let frame: unknown
        try { frame = JSON.parse(String(event.data)) } catch { return }
        if (!Array.isArray(frame) || frame.length < 5) return
        const eventName = frame[3]
        const payload = frame[4] as Record<string, unknown> | undefined
        if (!payload) return
        if (eventName === 'phx_reply') {
          if (payload.status === 'ok') {
            callbacks.onStatus?.(true)
            sendFrame('presence', { type: 'presence', event: 'track', payload: { user_id: session.user.id, online_at: new Date().toISOString() } })
          } else if (payload.status === 'error') {
            callbacks.onStatus?.(false)
          }
        } else if (eventName === 'postgres_changes') {
          callbacks.onMessage?.()
        } else if (eventName === 'broadcast') {
          const eventType = payload.event
          const eventPayload = payload.payload as Record<string, unknown> | undefined
          if (eventType === 'typing' && eventPayload && typeof eventPayload.user_id === 'string') {
            callbacks.onTyping?.(eventPayload.user_id, eventPayload.typing === true)
          } else if (eventType === 'refresh') {
            callbacks.onMessage?.()
          }
        } else if (eventName === 'presence_state') {
          presence.clear()
          const state = payload as Record<string, unknown>
          for (const [key, value] of Object.entries(state)) presence.set(key, value)
          publishPresence()
        } else if (eventName === 'presence_diff') {
          const joins = payload.joins as Record<string, unknown> | undefined
          const leaves = payload.leaves as Record<string, unknown> | undefined
          if (joins) for (const [key, value] of Object.entries(joins)) presence.set(key, value)
          if (leaves) for (const key of Object.keys(leaves)) presence.delete(key)
          publishPresence()
        }
      }

      socket.onerror = () => { callbacks.onStatus?.(false); socket?.close() }
      socket.onclose = () => {
        callbacks.onStatus?.(false)
        if (closed) return
        const delay = Math.min(15000, 1000 * (2 ** Math.min(reconnectAttempts, 4)))
        reconnectAttempts += 1
        reconnectTimer = setTimeout(() => void connect(), delay)
      }

      if (!heartbeatTimer) heartbeatTimer = setInterval(() => sendFrame('heartbeat', {}, 'phoenix', null), 25000)
      if (!tokenTimer) tokenTimer = setInterval(async () => {
        try {
          const refreshed = await getValidSession()
          sendFrame('access_token', { access_token: refreshed.access_token })
        } catch {
          callbacks.onStatus?.(false)
        }
      }, 5 * 60 * 1000)
    } catch {
      callbacks.onStatus?.(false)
      if (closed) return
      const delay = Math.min(15000, 1000 * (2 ** Math.min(reconnectAttempts, 4)))
      reconnectAttempts += 1
      reconnectTimer = setTimeout(() => void connect(), delay)
    }
  }

  void connect()

  return {
    broadcast(event: string, payload: Record<string, unknown>) {
      sendFrame('broadcast', { type: 'broadcast', event, payload })
    },
    unsubscribe() {
      closed = true
      if (heartbeatTimer) clearInterval(heartbeatTimer)
      if (tokenTimer) clearInterval(tokenTimer)
      if (reconnectTimer) clearTimeout(reconnectTimer)
      if (socket?.readyState === WebSocket.OPEN) sendFrame('phx_leave', {})
      socket?.close()
      socket = null
      callbacks.onStatus?.(false)
    },
  }
}


/** Subscribe to community-scoped changes that must refresh outside the currently open conversation. */
export function subscribeMyCommunityRealtime(onChange: (table?: string) => void) {
  let active = true
  let socket: WebSocket | null = null
  let reconnectDelay = 1000
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined
  let heartbeatTimer: ReturnType<typeof setInterval> | undefined
  let tokenTimer: ReturnType<typeof setInterval> | undefined
  let ref = 1
  let topic = ''

  const clearTimers = () => {
    if (heartbeatTimer !== undefined) clearInterval(heartbeatTimer)
    if (tokenTimer !== undefined) clearInterval(tokenTimer)
    heartbeatTimer = undefined
    tokenTimer = undefined
  }

  const send = (channel: string, event: string, payload: Record<string, unknown>) => {
    if (socket?.readyState !== WebSocket.OPEN) return
    socket.send(JSON.stringify({ topic: channel, event, payload, ref: String(ref++) }))
  }

  const reconnect = () => {
    if (!active) return
    if (reconnectTimer !== undefined) clearTimeout(reconnectTimer)
    reconnectTimer = setTimeout(() => void connect(), reconnectDelay)
    reconnectDelay = Math.min(15000, reconnectDelay * 2)
  }

  const connect = async () => {
    if (!active) return
    try {
      const session = await getValidSession()
      if (!active) return
      const { url, key } = config()
      topic = `realtime:community-${session.user.id}`
      const wsBase = url.replace(/^https:/, 'wss:').replace(/^http:/, 'ws:')
      const wsUrl = new URL(`${wsBase}/realtime/v1/websocket`)
      wsUrl.searchParams.set('apikey', key)
      wsUrl.searchParams.set('vsn', '1.0.0')
      socket = new WebSocket(wsUrl.toString())

      socket.onopen = () => {
        if (!active) return
        reconnectDelay = 1000
        send(topic, 'phx_join', {
          config: {
            broadcast: { ack: false, self: false },
            postgres_changes: [
              { event: '*', schema: 'public', table: 'conversations' },
              { event: '*', schema: 'public', table: 'conversation_members' },
              { event: '*', schema: 'public', table: 'messages' },
              { event: '*', schema: 'public', table: 'stories' },
              { event: '*', schema: 'public', table: 'story_views' },
              { event: '*', schema: 'public', table: 'story_reactions' },
            ],
          },
          access_token: session.access_token,
        })
        heartbeatTimer = setInterval(() => send('phoenix', 'heartbeat', {}), 25000)
        tokenTimer = setInterval(() => {
          void getValidSession().then(next => {
            send(topic, 'access_token', { access_token: next.access_token })
          }).catch(() => onChange())
        }, 240000)
      }

      socket.onmessage = event => {
        try {
          const message = JSON.parse(String(event.data)) as {
            event?: string
            payload?: { status?: string; data?: { table?: string } }
          }
          if (message.event === 'postgres_changes') onChange(message.payload?.data?.table)
          if (message.event === 'phx_reply' && message.payload?.status === 'error') onChange()
        } catch {
          // A later database refresh remains the recovery path for malformed frames.
        }
      }

      socket.onerror = () => onChange()
      socket.onclose = () => {
        clearTimers()
        if (active) reconnect()
      }
    } catch {
      if (active) reconnect()
    }
  }

  void connect()
  return () => {
    active = false
    clearTimers()
    if (reconnectTimer !== undefined) clearTimeout(reconnectTimer)
    socket?.close()
    socket = null
  }
}

/** Call an authenticated, JWT-verified Supabase Edge Function. */
export async function invokeAdminFunction<T>(payload: Record<string, unknown>): Promise<T> {
  const { url, key } = config()
  const session = await getValidSession()
  const response = await fetch(`${url}/functions/v1/invite-code-admin`, {
    method: 'POST',
    headers: {
      apikey: key,
      Authorization: `Bearer ${session.access_token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : `Admin request failed (${response.status})`)
  }
  return data as T
}

export async function cloudStorageUploadToBucket(bucket: string, storagePath: string, file: Blob): Promise<void> {
  const { url, key } = config()
  const session = await getValidSession()
  const encodedPath = storagePath.split('/').map(encodeURIComponent).join('/')
  const response = await fetch(`${url}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${session.access_token}`, 'Content-Type': storageContentType(file), 'x-upsert': 'false' },
    body: file,
  })
  if (!response.ok) {
    const data = await response.json().catch(() => ({}))
    throw new Error(typeof data.message === 'string' ? data.message : `Upload failed (${response.status})`)
  }
}

export async function cloudStorageSignedUrlsFromBucket(bucket: string, storagePaths: string[], expiresIn = 3600): Promise<Record<string, string>> {
  const paths = [...new Set(storagePaths.filter(Boolean))]
  if (!paths.length) return {}
  const { url, key } = config()
  const session = await getValidSession()
  const response = await fetch(`${url}/storage/v1/object/sign/${encodeURIComponent(bucket)}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ expiresIn, paths }),
  })
  if (!response.ok) throw new Error('Could not prepare private image links')
  const rows = await response.json() as Array<{ path: string; signedURL?: string; signedUrl?: string }>
  return Object.fromEntries(rows.map(row => [row.path, resolveStorageSignedUrl(row.signedURL ?? row.signedUrl ?? '', url)]))
}
