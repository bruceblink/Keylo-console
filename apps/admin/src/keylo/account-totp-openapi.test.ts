import { describe, expect, it } from 'vitest'

import { dereference, located, request, scenario, specification } from './openapi-pairing'

describe.skipIf(!specification)('本人验证器接口配对', () => {
  it('核对会话范围、来源和防伪要求', () => {
    for (const id of [
      'getAccountTotp',
      'enrollAccountTotp',
      'verifyAccountTotp',
      'disableAccountTotp',
    ]) {
      const { path, method, operation } = located(id)
      expect(path).toMatch(/^\/account\/totp(?:\/(enroll|verify|disable))?$/)
      expect(operation['x-access-scope']).toBe('session')
      expect(operation.security).toEqual(
        method === 'get' ? [{ sessionCookie: [] }] : [{ sessionCookie: [], csrfToken: [] }],
      )
      for (const status of ['400', '401', '403', '409', '429', '503']) {
        expect(operation.responses[status]).toBeDefined()
      }
    }
    for (const id of ['enrollAccountTotp', 'verifyAccountTotp', 'disableAccountTotp']) {
      expect(located(id).operation.parameters?.map(dereference)).toEqual(
        expect.arrayContaining([expect.objectContaining({ name: 'Origin', required: true })]),
      )
    }
  })

  it('按规格完成状态、登记、验证和停用请求', async () => {
    const status = { enabled: false, required: false, available: true }
    const verify = request<{ enrollment_id: string; code: string }>('verifyAccountTotp')
    const enrollment = {
      enrollment_id: verify.enrollment_id,
      secret: 'JBSWY3DPEHPK3PXP',
      provisioning_uri: 'otpauth://totp/Keylo:test?secret=JBSWY3DPEHPK3PXP',
      expires_at: '2027-01-01T00:05:00Z',
    }
    const { client, verifyCalls } = scenario([
      { id: 'getBootstrap', status: 200 },
      { id: 'getAccountTotp', status: 200, json: status },
      { id: 'enrollAccountTotp', status: 200, json: enrollment },
      { id: 'verifyAccountTotp', status: 200, json: { enabled: true } },
      { id: 'disableAccountTotp', status: 200, json: { enabled: false } },
    ])
    await client.bootstrap()
    await expect(client.getAccountTotp()).resolves.toEqual(status)
    await expect(client.enrollAccountTotp(request('enrollAccountTotp'))).resolves.toEqual(
      enrollment,
    )
    await expect(client.verifyAccountTotp(verify)).resolves.toEqual({ enabled: true })
    await expect(client.disableAccountTotp(request('disableAccountTotp'))).resolves.toEqual({
      enabled: false,
    })
    verifyCalls()
  })
})
