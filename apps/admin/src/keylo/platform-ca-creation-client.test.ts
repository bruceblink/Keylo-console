import { describe, expect, it, vi } from 'vitest'

import { KeyloClient } from './client'
import { createPlatformCertificateProfileSchema } from './platform-certificate-profile-contracts'
import { createPlatformTrustDomainSchema } from './platform-trust-domain-contracts'

const etag = `"${'a'.repeat(64)}"`
const operation = 'operation-1234567890'
const domain = { id: 'domain-1', name: 'example.test', status: 'active' }
const profile = {
  id: 'profile-1',
  name: 'Server',
  trust_domain_id: domain.id,
  trust_domain: domain.name,
  version: '9223372036854775807',
  profile_type: 'server',
  status: 'draft',
  activation_available: true,
}

function authenticated() {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(
    Response.json({
      user: { id: 'admin', name: 'Admin' },
      organizations: [],
      permissions: [],
      platform_permissions: [],
      csrf_token: 'csrf',
    }),
  )
  return { fetcher, client: new KeyloClient(fetcher) }
}

describe('平台私有 CA 创建接口', () => {
  it('发送归一化的请求、操作 ID 和证明，核验强版本且不发送 If-Match', async () => {
    const { client, fetcher } = authenticated()
    fetcher
      .mockResolvedValueOnce(Response.json(domain, { status: 201, headers: { ETag: etag } }))
      .mockResolvedValueOnce(Response.json(profile, { status: 201, headers: { ETag: etag } }))
    await client.session()
    await expect(
      client.createPlatformTrustDomain({ name: ' Example.TEST ' }, operation, 'proof'),
    ).resolves.toEqual({ data: domain, etag })
    await expect(
      client.createPlatformCertificateProfile(
        {
          name: ' Server ',
          trust_domain_id: domain.id,
          version: profile.version,
          profile_type: 'server',
        },
        operation,
        'proof',
      ),
    ).resolves.toEqual({ data: profile, etag })
    for (const [index, path, body] of [
      [1, '/platform/trust-domains', { name: 'example.test' }],
      [
        2,
        '/platform/certificate-profiles',
        {
          name: 'Server',
          trust_domain_id: domain.id,
          version: profile.version,
          profile_type: 'server',
        },
      ],
    ] as const) {
      const [url, options] = fetcher.mock.calls[index]!
      expect(url).toBe('/api/v1' + path)
      expect(options?.method).toBe('POST')
      expect(typeof options?.body).toBe('string')
      expect(JSON.parse(options?.body as string)).toEqual(body)
      const headers = new Headers(options?.headers)
      expect(headers.get('Idempotency-Key')).toBe(operation)
      expect(headers.get('X-Step-Up-Proof')).toBe('proof')
      expect(headers.get('If-Match')).toBeNull()
    }
  })

  it.each(['a..b', '-a.test', 'a-.test', 'a'.repeat(64), 'a\nb', '界.test', ''])(
    '拒绝无效域名 %j',
    (name) => {
      expect(createPlatformTrustDomainSchema.safeParse({ name }).success).toBe(false)
    },
  )

  it.each(['0', '01', '-1', '1.1', '9223372036854775808', '1e3'])('拒绝无效版本 %j', (version) => {
    expect(
      createPlatformCertificateProfileSchema.safeParse({
        name: 'Server',
        trust_domain_id: domain.id,
        version,
        profile_type: 'server',
      }).success,
    ).toBe(false)
  })

  it('拒绝不匹配的响应或弱 ETag', async () => {
    const { client, fetcher } = authenticated()
    fetcher
      .mockResolvedValueOnce(
        Response.json({ ...domain, name: 'other.test' }, { status: 201, headers: { ETag: etag } }),
      )
      .mockResolvedValueOnce(Response.json(domain, { status: 201, headers: { ETag: 'W/' + etag } }))
      .mockResolvedValueOnce(
        Response.json(
          { ...profile, trust_domain_id: 'other' },
          { status: 201, headers: { ETag: etag } },
        ),
      )
    await client.session()
    await Promise.all(
      Array.from({ length: 2 }, () =>
        expect(
          client.createPlatformTrustDomain({ name: domain.name }, operation),
        ).rejects.toMatchObject({ code: 'invalid_response' }),
      ),
    )
    await expect(
      client.createPlatformCertificateProfile(
        {
          name: profile.name,
          trust_domain_id: domain.id,
          version: profile.version,
          profile_type: 'server',
        },
        operation,
      ),
    ).rejects.toMatchObject({ code: 'invalid_response' })
  })

  it('目录搜索按字面传递 Unicode 和特殊字符并拒绝控制字符', async () => {
    const { client, fetcher } = authenticated()
    const page = { items: [], pagination: { page: 1, page_size: 20, total: 0, total_pages: 0 } }
    fetcher.mockResolvedValueOnce(Response.json(page)).mockResolvedValueOnce(Response.json(page))
    await client.session()
    await client.listPlatformTrustDomains({ page: 1, page_size: 20, q: ' 域%_ ', status: 'active' })
    await client.listPlatformCertificateProfiles({ page: 1, page_size: 20, q: ' 策略 ' })
    const domainUrl = fetcher.mock.calls[1]?.[0]
    const profileUrl = fetcher.mock.calls[2]?.[0]
    if (typeof domainUrl !== 'string' || typeof profileUrl !== 'string') {
      throw new Error('目录请求缺少 URL')
    }
    expect(new URL(domainUrl, 'https://example.test').searchParams.get('q')).toBe('域%_')
    expect(new URL(profileUrl, 'https://example.test').searchParams.get('q')).toBe('策略')
    await expect(
      client.listPlatformTrustDomains({ page: 1, page_size: 20, q: 'x\n' }),
    ).rejects.toMatchObject({ code: 'invalid_input' })
    expect(fetcher).toHaveBeenCalledTimes(3)
  })
})
