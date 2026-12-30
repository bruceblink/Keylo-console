import { describe, expect, it, vi } from 'vitest'

import { receiptKey } from './business-receipts'
import { KeyloClient } from './client'
import type { Session } from './contracts'
import { profileSchema, profileUpdateSchema } from './profile-contracts'

const etag = `"${'a'.repeat(64)}"`
const nextEtag = `"${'b'.repeat(64)}"`
const operation = 'operation-1234567890'
const profile = {
  user_id: 'user-1',
  username: 'alice',
  display_name: null,
  email_verified: true,
  totp_enabled: false,
  passkey_enabled: true,
  created_at: '2026-12-01T00:00:00Z',
}

describe('个人资料接口', () => {
  it('本人回执只绑定当前账号，无需组织或平台权限', () => {
    const session: Session = {
      user: { id: 'user-1', name: 'alice' },
      organizations: [],
      permissions: [],
      platform_permissions: [],
      csrf_token: 'csrf',
    }
    expect(receiptKey(session, { type: 'personal', userId: 'user-1' }, 'profile')).toBeDefined()
    expect(receiptKey(session, { type: 'personal', userId: 'other' }, 'profile')).toBeUndefined()
    expect(receiptKey(session, { type: 'platform' }, 'profile')).toBeUndefined()
    expect(receiptKey(undefined, { type: 'personal', userId: 'user-1' }, 'profile')).toBeUndefined()
  })

  it('按 Unicode 字符数限制显示名称，拒绝空值以外的非法输入', () => {
    expect(profileSchema.safeParse(profile).success).toBe(true)
    expect(profileSchema.safeParse({ ...profile, email: 'hidden@example.test' }).success).toBe(
      false,
    )
    expect(profileUpdateSchema.safeParse({ display_name: null }).success).toBe(true)
    expect(profileUpdateSchema.safeParse({ display_name: '名'.repeat(100) }).success).toBe(true)
    for (const name of ['', ' ', ' A', 'A\nB', '名'.repeat(101)]) {
      expect(profileUpdateSchema.safeParse({ display_name: name }).success).toBe(false)
    }
    expect(profileUpdateSchema.safeParse({}).success).toBe(false)
    expect(profileUpdateSchema.safeParse({ display_name: null, user_id: 'other' }).success).toBe(
      false,
    )
  })

  it('读取本人并使用原版本、操作 ID 和复验证明写入', async () => {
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
      .mockResolvedValueOnce(Response.json(profile, { headers: { ETag: etag } }))
      .mockResolvedValueOnce(Response.json({ user_id: 'user-1' }, { headers: { ETag: nextEtag } }))
    const client = new KeyloClient(fetcher)
    await client.bootstrap()
    await expect(client.getMyProfile('user-1')).resolves.toEqual({ data: profile, etag })
    await expect(
      client.replaceMyProfile('user-1', { display_name: 'Alice' }, etag, operation, 'proof'),
    ).resolves.toEqual({ data: { user_id: 'user-1' }, etag: nextEtag })
    expect(fetcher.mock.calls[1]![0]).toBe('/api/v1/account/profile')
    expect(fetcher.mock.calls[2]![0]).toBe('/api/v1/account/profile')
    const headers = new Headers(fetcher.mock.calls[2]![1]?.headers)
    expect(headers.get('If-Match')).toBe(etag)
    expect(headers.get('Idempotency-Key')).toBe(operation)
    expect(headers.get('X-Step-Up-Proof')).toBe('proof')
    expect(headers.get('X-CSRF-Token')).toBe('csrf')
    expect(fetcher.mock.calls[2]![1]?.body).toBe('{"display_name":"Alice"}')
  })

  it('拒绝其他账号、弱版本和不匹配的写入响应', async () => {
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
      .mockResolvedValueOnce(
        Response.json({ ...profile, user_id: 'other' }, { headers: { ETag: etag } }),
      )
      .mockResolvedValueOnce(Response.json(profile, { headers: { ETag: 'W/"weak"' } }))
      .mockResolvedValueOnce(Response.json({ user_id: 'other' }, { headers: { ETag: nextEtag } }))
    const client = new KeyloClient(fetcher)
    await client.bootstrap()
    await expect(client.getMyProfile('user-1')).rejects.toMatchObject({ code: 'invalid_response' })
    await expect(client.getMyProfile('user-1')).rejects.toMatchObject({ code: 'invalid_response' })
    await expect(
      client.replaceMyProfile('user-1', { display_name: null }, etag, operation),
    ).rejects.toMatchObject({ code: 'invalid_response' })
  })
})
