import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseCloudResponse, resolveStorageSignedUrl } from './cloud-client.ts'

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
