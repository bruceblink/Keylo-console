import { expect, it, vi } from 'vitest'

import { KeyloClient } from './client'

const id = '00000000-0000-4000-8000-000000000003'
const etag = `"${'a'.repeat(64)}"`
const operation = '0195b4e2-0000-7000-8000-000000000001'
const deleted = { id, result_deleted_at: '2026-12-27T12:00:00Z' }

it('删除导出结果校验版本、请求头和返回的任务标识', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      Response.json({
        installation: 'ready',
        mode: 'standalone-admin',
        site_name: 'Keylo',
        public_url: null,
        mfa_setup_available: true,
        mfa_setup_required: false,
        modules: [],
        login_methods: ['password'],
        api_version: '1',
        csrf_token: 'csrf',
      }),
    )
    .mockResolvedValueOnce(Response.json(deleted))
    .mockResolvedValueOnce(
      Response.json({ ...deleted, id: '00000000-0000-4000-8000-000000000004' }),
    )
  const client = new KeyloClient(fetcher)
  await client.bootstrap()
  await expect(client.deleteOrganizationJobResult('org', id, '', operation)).rejects.toMatchObject({
    code: 'invalid_etag',
  })
  await expect(
    client.deleteOrganizationJobResult('org', id, etag, operation, 'proof'),
  ).resolves.toEqual(deleted)
  const [url, init] = fetcher.mock.calls[1]!
  expect(url).toBe(`/api/v1/organizations/org/jobs/${id}/result`)
  expect(init?.method).toBe('DELETE')
  expect(init?.body).toBeUndefined()
  const headers = new Headers(init?.headers)
  expect(headers.get('If-Match')).toBe(etag)
  expect(headers.get('Idempotency-Key')).toBe(operation)
  expect(headers.get('X-Step-Up-Proof')).toBe('proof')
  expect(headers.get('X-CSRF-Token')).toBe('csrf')
  await expect(
    client.deleteOrganizationJobResult('org', id, etag, operation),
  ).rejects.toMatchObject({ code: 'invalid_response' })
})
