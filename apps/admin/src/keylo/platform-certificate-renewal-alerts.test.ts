import { describe, expect, it, vi } from 'vitest'

import { KeyloClient } from './client'
import { dereference, located, scenario, spec, specification } from './openapi-pairing'
import { platformCertificateRenewalAlertPageSchema } from './platform-certificate-renewal-alert-contracts'

const alert = {
  certificate_id: 'cert-1',
  subject: 'CN=node.example.test',
  trust_domain: 'example.test',
  not_after: '2026-12-30T00:00:00Z',
  severity: 'expired',
  renewal_status: null,
  recovery_status: 'failed',
}
const page = { items: [alert], pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 } }

describe('续期告警客户端', () => {
  it('只读请求传递筛选和取消信号，拒绝非法输入和额外响应字段', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(page))
      .mockResolvedValueOnce(Response.json({ ...page, items: [{ ...alert, pem: 'unexpected' }] }))
    const client = new KeyloClient(fetcher)
    const signal = new AbortController().signal
    await expect(
      client.listPlatformCertificateRenewalAlerts(
        {
          page: 1,
          page_size: 20,
          within_days: 7,
          severity: 'expired',
        },
        signal,
      ),
    ).resolves.toEqual(page)
    expect(fetcher.mock.calls[0]?.[0]).toBe(
      '/api/v1/platform/certificate-renewal-alerts?page=1&page_size=20&within_days=7&severity=expired',
    )
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({ method: 'GET' })
    await expect(
      client.listPlatformCertificateRenewalAlerts({ within_days: 0 }),
    ).rejects.toMatchObject({ code: 'invalid_input' })
    await expect(
      client.listPlatformCertificateRenewalAlerts({ within_days: 366 }),
    ).rejects.toMatchObject({ code: 'invalid_input' })
    await expect(
      client.listPlatformCertificateRenewalAlerts({ severity: 'unknown' } as never),
    ).rejects.toMatchObject({ code: 'invalid_input' })
    await expect(client.listPlatformCertificateRenewalAlerts({})).rejects.toMatchObject({
      code: 'invalid_response',
    })
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(
      platformCertificateRenewalAlertPageSchema.safeParse({
        ...page,
        items: [{ ...alert, renewal_status: 'unknown' }],
      }).success,
    ).toBe(false)
  })
})

describe.skipIf(!specification)('续期告警配对规格', () => {
  it('匹配读取权限、参数和响应字段', async () => {
    const id = 'listPlatformCertificateRenewalAlerts'
    const { path, method, operation } = located(id)
    expect({ path, method }).toEqual({
      path: '/platform/certificate-renewal-alerts',
      method: 'get',
    })
    expect(Object.keys(spec().paths[path]!)).toEqual(['get'])
    expect(operation).toMatchObject({
      'x-access-scope': 'platform',
      'x-required-permission': 'platform.private_ca.certificates.read',
    })
    expect(operation.parameters?.map(dereference).map((parameter) => parameter.name)).toEqual([
      'page',
      'page_size',
      'within_days',
      'severity',
    ])
    const days = operation.parameters
      ?.map(dereference)
      .find((parameter) => parameter.name === 'within_days')
    expect(days?.schema).toMatchObject({ type: 'integer', minimum: 1, maximum: 365, default: 30 })
    const schemas = spec().components.schemas
    expect(schemas.PlatformRenewalAlertSeverity.enum).toEqual(['expired', 'expiring'])
    expect(schemas.PlatformRenewalTaskStatus).toMatchObject({
      oneOf: [
        { type: 'string', enum: ['queued', 'running', 'succeeded', 'failed', 'cancelled'] },
        { type: 'null' },
      ],
    })
    expect(schemas.PlatformRenewalAlert.required).toEqual([
      'certificate_id',
      'subject',
      'trust_domain',
      'not_after',
      'severity',
      'renewal_status',
      'recovery_status',
    ])
    const { client, verifyCalls } = scenario([
      {
        id,
        status: 200,
        query: { page: '2', page_size: '10', within_days: '30', severity: 'expiring' },
      },
    ])
    await expect(
      client.listPlatformCertificateRenewalAlerts({
        page: 2,
        page_size: 10,
        within_days: 30,
        severity: 'expiring',
      }),
    ).resolves.toEqual(expect.any(Object))
    verifyCalls()
  })
})
