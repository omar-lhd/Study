import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { getValidCloudSession, parseCloudResponse, resolveStorageSignedUrl, signOutCloud } from './cloud-client.ts'

describe('PostgREST response parsing', () => {
  it('accepts the default 201 Created response with an empty body', async () => {
    const response = new Response(null, { status: 201 })
    assert.equal(await parseCloudResponse<void>(response), undefined)
  })

  it('accepts 204 and 205 no-content responses', async () => {
    assert.equal(await parseCloudResponse<void>(new Response(null, { status: 204 })), undefined)
    assert.equal(await parseCloudResponse<void>(new Response(null, { status: 205 })), undefined)
  })

  it('parses JSON representations and JSON null responses', async () => {
    const rows = new Response('[{"id":"message-1"}]', { status: 201, headers: { 'Content-Type': 'application/json' } })
    const emptyValue = new Response('null', { status: 200, headers: { 'Content-Type': 'application/json' } })
    assert.deepEqual(await parseCloudResponse<Array<{ id: string }>>(rows), [{ id: 'message-1' }])
    assert.equal(await parseCloudResponse<null>(emptyValue), null)
  })

  it('does not silently accept malformed non-empty JSON', async () => {
    await assert.rejects(() => parseCloudResponse(new Response('{broken', { status: 200 })))
  })
})

describe('private Storage signed URL resolution', () => {
  const projectUrl = 'https://example-project.supabase.co'

  it('resolves the Storage API relative path under /storage/v1', () => {
    assert.equal(
      resolveStorageSignedUrl('/object/sign/chat-media/file.png?token=abc', projectUrl),
      'https://example-project.supabase.co/storage/v1/object/sign/chat-media/file.png?token=abc',
    )
  })

  it('does not duplicate the Storage API prefix when it is already present', () => {
    assert.equal(
      resolveStorageSignedUrl('/storage/v1/object/sign/chat-media/file.png?token=abc', projectUrl),
      'https://example-project.supabase.co/storage/v1/object/sign/chat-media/file.png?token=abc',
    )
  })

  it('preserves an absolute signed URL unchanged', () => {
    const absolute = 'https://cdn.example.test/object/sign/chat-media/file.png?token=abc'
    assert.equal(resolveStorageSignedUrl(absolute, projectUrl), absolute)
  })
})

function installBrowserSession(session: Record<string, unknown>) {
  const values = new Map<string, string>([['psc:supabase-auth:v1', JSON.stringify(session)]])
  const localStorage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) },
  }
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const previousNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage, dispatchEvent: () => true },
  })
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { onLine: true },
  })
  return {
    localStorage,
    restore() {
      if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow)
      else Reflect.deleteProperty(globalThis, 'window')
      if (previousNavigator) Object.defineProperty(globalThis, 'navigator', previousNavigator)
      else Reflect.deleteProperty(globalThis, 'navigator')
    },
  }
}

describe('Auth session lifecycle', () => {
  it('serializes concurrent refresh-token rotations into one request', async () => {
    const browser = installBrowserSession({
      access_token: 'expired-access',
      refresh_token: 'single-use-refresh',
      expires_at: 1,
      user: { id: 'user-1', email: 'user@example.test' },
    })
    const previousFetch = globalThis.fetch
    const previousUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const previousKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example-project.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'public-test-key'
    let calls = 0
    globalThis.fetch = (async () => {
      calls += 1
      await Promise.resolve()
      return new Response(JSON.stringify({
        access_token: 'fresh-access',
        refresh_token: 'rotated-refresh',
        expires_in: 3600,
        user: { id: 'user-1', email: 'user@example.test' },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }) as typeof fetch

    try {
      const [first, second] = await Promise.all([getValidCloudSession(), getValidCloudSession()])
      assert.equal(calls, 1)
      assert.equal(first.access_token, 'fresh-access')
      assert.equal(second.refresh_token, 'rotated-refresh')
      const stored = JSON.parse(browser.localStorage.getItem('psc:supabase-auth:v1') ?? '{}')
      assert.equal(stored.refresh_token, 'rotated-refresh')
    } finally {
      globalThis.fetch = previousFetch
      if (previousUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
      else process.env.NEXT_PUBLIC_SUPABASE_URL = previousUrl
      if (previousKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = previousKey
      browser.restore()
    }
  })

  it('signs out only the current device session', () => {
    const browser = installBrowserSession({
      access_token: 'current-access',
      refresh_token: 'current-refresh',
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: { id: 'user-1', email: 'user@example.test' },
    })
    const previousFetch = globalThis.fetch
    const previousUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const previousKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example-project.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'public-test-key'
    let requestedUrl = ''
    globalThis.fetch = (async (input) => {
      requestedUrl = String(input)
      return new Response(null, { status: 204 })
    }) as typeof fetch

    try {
      signOutCloud()
      assert.equal(requestedUrl, 'https://example-project.supabase.co/auth/v1/logout?scope=local')
      assert.equal(browser.localStorage.getItem('psc:supabase-auth:v1'), null)
    } finally {
      globalThis.fetch = previousFetch
      if (previousUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
      else process.env.NEXT_PUBLIC_SUPABASE_URL = previousUrl
      if (previousKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = previousKey
      browser.restore()
    }
  })
})
