import { describe, expect, it } from 'vitest'

import { dereference, located, request, scenario, specification } from './openapi-pairing'

describe.skipIf(!specification)('本人验证器接口配对', () => {
  it('核对会话范围、来源和防伪要求', () => {
    for (const id of [
      'getAccountTotp',
      'enrollAccountTotp',
      'verifyAccountTotp',
      'disableAccountTotp',
      'getAccountTotpRecoveryCodes',
      'regenerateAccountTotpRecoveryCodes',
      'startAccountTotpRebind',
      'confirmAccountTotpRebind',
      'getAccountTotpNotifications',
    ]) {
      const { path, method, operation } = located(id)
      expect(path).toMatch(
        /^\/account\/totp(?:\/(enroll|verify|disable|recovery-codes|notifications|rebind(?:\/confirm)?))?$/,
      )
      const rebind = path.includes('/rebind')
      expect(operation['x-access-scope']).toBe(rebind ? 'preauth' : 'session')
      expect(operation.security).toEqual(
        rebind
          ? [
              { preauthCookie: [], csrfToken: [] },
              { sessionCookie: [], csrfToken: [] },
            ]
          : method === 'get'
            ? [{ sessionCookie: [] }]
            : [{ sessionCookie: [], csrfToken: [] }],
      )
      for (const status of ['400', '403', '429', '503', ...(method === 'post' ? ['409'] : [])]) {
        expect(operation.responses[status]).toBeDefined()
      }
    }
    for (const id of ['enrollAccountTotp', 'verifyAccountTotp', 'disableAccountTotp']) {
      expect(located(id).operation.parameters?.map(dereference)).toEqual(
        expect.arrayContaining([expect.objectContaining({ name: 'Origin', required: true })]),
      )
    }
  })

  it('按规格读取通知与剩余数量，补领和换绑只返回一次码组', async () => {
    const codes = Array.from(
      { length: 10 },
      (_, index) => `${index.toString(16).padStart(8, '0')}-00000000-00000000-00000000`,
    )
    const enrollment = {
      enrollment_id: 'a'.repeat(43),
      secret: 'JBSWY3DPEHPK3PXP',
      provisioning_uri: 'otpauth://totp/Keylo:test?secret=JBSWY3DPEHPK3PXP',
      expires_at: '2027-01-01T00:05:00Z',
    }
    const { client, verifyCalls } = scenario([
      { id: 'getBootstrap', status: 200 },
      { id: 'getAccountTotpRecoveryCodes', status: 200, json: { remaining: 4 } },
      { id: 'getAccountTotpNotifications', status: 200, json: { events: [] } },
      { id: 'regenerateAccountTotpRecoveryCodes', status: 200, json: { recovery_codes: codes } },
      { id: 'startAccountTotpRebind', status: 200, json: enrollment },
      {
        id: 'confirmAccountTotpRebind',
        status: 200,
        json: { enabled: true, recovery_codes: codes },
      },
    ])
    await client.bootstrap()
    await expect(client.getAccountTotpRecoveryCount()).resolves.toEqual({ remaining: 4 })
    await expect(client.getAccountTotpNotifications()).resolves.toEqual({ events: [] })
    await client.regenerateAccountTotpRecoveryCodes({
      password: 'example-password',
      code: '123456',
    })
    await client.startAccountTotpRebind({
      username: 'example-user',
      password: 'example-password',
      code: '123456',
    })
    await client.confirmAccountTotpRebind({
      enrollment_id: enrollment.enrollment_id,
      code: '123456',
    })
    verifyCalls()
  })

  it('按规格完成状态、登记、验证和停用请求', async () => {
    const status = { enabled: false, required: false, available: true }
    const verify = request<{ enrollment_id: string; code: string; recovery_codes: true }>(
      'verifyAccountTotp',
    )
    const codes = Array.from(
      { length: 10 },
      (_, index) => `${index.toString(16).padStart(8, '0')}-00000000-00000000-00000000`,
    )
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
      { id: 'verifyAccountTotp', status: 200, json: { enabled: true, recovery_codes: codes } },
      { id: 'disableAccountTotp', status: 200, json: { enabled: false } },
    ])
    await client.bootstrap()
    await expect(client.getAccountTotp()).resolves.toEqual(status)
    await expect(client.enrollAccountTotp(request('enrollAccountTotp'))).resolves.toEqual(
      enrollment,
    )
    await expect(client.enableAccountTotp(verify)).resolves.toEqual({
      enabled: true,
      recovery_codes: codes,
    })
    await expect(client.disableAccountTotp(request('disableAccountTotp'))).resolves.toEqual({
      enabled: false,
    })
    verifyCalls()
  })
})
