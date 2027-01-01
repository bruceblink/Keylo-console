import { describe, expect, it, vi } from 'vitest'

import { KeyloClient } from './client'
import {
  createPlatformWorkloadIdentitySchema,
  publicLeafCertificateSchema,
  workloadDeviceNameSchema,
} from './platform-workload-create-contracts'

const certificate = '-----BEGIN CERTIFICATE-----\nMAMCAQA=\n-----END CERTIFICATE-----'
const binding = {
  id: 'binding-1',
  principal_id: 'device-1',
  principal_type: 'device',
  trust_domain: 'example.test',
  workload_path: '/workload/device',
  status: 'active',
  not_before: '2026-01-01T00:00:00Z',
  not_after: '2027-01-01T00:00:00Z',
}
const etag = '"' + 'a'.repeat(64) + '"'
const operation = '123e4567-e89b-42d3-a456-426614174000'
const candidate = { principal_id: 'device-1', principal_type: 'device', display_name: 'Device' }
const page = {
  items: [candidate],
  pagination: { page: 2, page_size: 10, total: 11, total_pages: 2 },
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

describe('平台工作负载身份创建', () => {
  it('拒绝私钥、证书链、非 PEM 和超长输入', () => {
    expect(publicLeafCertificateSchema.parse('  ' + certificate + '\n')).toBe(certificate)
    for (const value of [
      certificate + '\n' + certificate,
      '-----BEGIN PRIVATE KEY-----\nMAMCAQA=\n-----END PRIVATE KEY-----',
      '-----BEGIN CERTIFICATE-----\n%%%\n-----END CERTIFICATE-----',
      certificate.replace('MAMCAQA=', 'A'.repeat(32768)),
      '',
    ]) {
      expect(publicLeafCertificateSchema.safeParse(value).success).toBe(false)
    }
  })

  it('按 UTF-8 字节验证设备名称并拒绝多余字段', () => {
    expect(workloadDeviceNameSchema.parse('  设备  ')).toBe('设备')
    for (const name of ['', 'a\nb', '界'.repeat(86), '\uD800']) {
      expect(workloadDeviceNameSchema.safeParse(name).success).toBe(false)
    }
    expect(
      createPlatformWorkloadIdentitySchema.safeParse({
        certificate_pem: certificate,
        principal: { type: 'new_device', display_name: 'Device', api_key: 'secret' },
      }).success,
    ).toBe(false)
  })

  it('候选查询传递字面关键词，创建使用强版本和原操作证明', async () => {
    const { client, fetcher } = authenticated()
    fetcher
      .mockResolvedValueOnce(Response.json(page))
      .mockResolvedValueOnce(Response.json(binding, { status: 201, headers: { ETag: etag } }))
    await client.session()
    await expect(
      client.listPlatformWorkloadIdentityCandidates({ page: 2, page_size: 10, q: ' 设备%_ ' }),
    ).resolves.toEqual(page)
    const input = {
      certificate_pem: certificate,
      principal: { type: 'existing', principal_id: 'device-1' },
    } as const
    await expect(client.createPlatformWorkloadIdentity(input, operation, 'proof')).resolves.toEqual(
      { data: binding, etag },
    )
    const [url, get] = fetcher.mock.calls[1]!
    if (typeof url !== 'string') {
      throw new Error('候选请求缺少 URL')
    }
    const query = new URL(url, 'https://example.test').searchParams
    expect(Object.fromEntries(query)).toEqual({ page: '2', page_size: '10', q: '设备%_' })
    expect(get?.method).toBe('GET')
    const [postUrl, post] = fetcher.mock.calls[2]!
    expect(postUrl).toBe('/api/v1/platform/workload-identities')
    expect(post?.method).toBe('POST')
    expect(JSON.parse(post?.body as string)).toEqual(input)
    const headers = new Headers(post?.headers)
    expect(headers.get('Idempotency-Key')).toBe(operation)
    expect(headers.get('X-Step-Up-Proof')).toBe('proof')
    expect(headers.get('If-Match')).toBeNull()
  })

  it('拒绝不匹配的主体、状态和弱 ETag，且无效输入不发送', async () => {
    const { client, fetcher } = authenticated()
    fetcher
      .mockResolvedValueOnce(
        Response.json(
          { ...binding, principal_id: 'other' },
          { status: 201, headers: { ETag: etag } },
        ),
      )
      .mockResolvedValueOnce(
        Response.json({ ...binding, status: 'disabled' }, { status: 201, headers: { ETag: etag } }),
      )
      .mockResolvedValueOnce(
        Response.json(binding, { status: 201, headers: { ETag: 'W/' + etag } }),
      )
    await client.session()
    const input = {
      certificate_pem: certificate,
      principal: { type: 'existing', principal_id: 'device-1' },
    } as const
    await Promise.all(
      Array.from({ length: 3 }, () =>
        expect(client.createPlatformWorkloadIdentity(input, operation)).rejects.toMatchObject({
          code: 'invalid_response',
        }),
      ),
    )
    await expect(
      client.createPlatformWorkloadIdentity({ ...input, certificate_pem: 'private' }, operation),
    ).rejects.toMatchObject({ code: 'invalid_input' })
    await expect(
      client.listPlatformWorkloadIdentityCandidates({ page: 1, page_size: 10, q: 'x\n' }),
    ).rejects.toMatchObject({ code: 'invalid_input' })
    expect(fetcher).toHaveBeenCalledTimes(4)
  })
})
