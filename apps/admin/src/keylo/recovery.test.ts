import { expect, it, vi } from 'vitest'

import { KeyloError } from './client'
import { type Bootstrap } from './contracts'
import { signInPath } from './navigation'
import { installAndCheck, safeReturn } from './recovery'

const input = {
  installation_credential: 'secret',
  organization_name: 'Org',
  administrator: { username: 'admin', password: 'secret' },
}
const bootstrap: Bootstrap = {
  installation: 'ready',
  mode: 'standalone-admin',
  site_name: 'Keylo Console',
  public_url: null,
  mfa_setup_available: true,
  mfa_setup_required: false,
  modules: [],
  login_methods: ['password'],
  api_version: '1',
  csrf_token: 'pre-token',
}

it('安装结果未知时只读取入口，不重复写入', async () => {
  const client = {
    install: vi
      .fn<() => Promise<unknown>>()
      .mockRejectedValue(new KeyloError(0, { code: 'timeout', message: '', request_id: '' })),
    bootstrap: vi.fn<() => Promise<Bootstrap>>().mockResolvedValue(bootstrap),
  }
  expect(await installAndCheck(client, input)).toEqual({
    kind: 'checked',
    bootstrap,
    lostCodes: false,
  })
  expect(client.install).toHaveBeenCalledTimes(1)
  expect(client.bootstrap).toHaveBeenCalledTimes(1)
})

it('带验证器的安装先返回一次性恢复码，响应丢失时不重放', async () => {
  const codes = Array.from(
    { length: 10 },
    (_, index) => `${index.toString(16).padStart(8, '0')}-00000000-00000000-00000000`,
  )
  const installation = {
    ...input,
    mode: 'platform' as const,
    deployment_mode: 'standalone-admin' as const,
    site_name: 'Test',
    public_url: 'https://example.test',
    totp: { secret: 'synthetic', code: '123456' },
    recovery_codes: true as const,
  }
  const client = {
    install: vi.fn<() => Promise<unknown>>().mockResolvedValue({
      organization_id: null,
      administrator_id: 'user',
      recovery_codes: codes,
    }),
    bootstrap: vi.fn<() => Promise<Bootstrap>>().mockResolvedValue(bootstrap),
  }
  expect(await installAndCheck(client, installation)).toEqual({ kind: 'recovery', codes })
  expect(client.bootstrap).not.toHaveBeenCalled()
  client.install.mockRejectedValueOnce(
    new KeyloError(0, { code: 'timeout', message: '', request_id: '' }),
  )
  expect(await installAndCheck(client, installation)).toEqual({
    kind: 'checked',
    bootstrap,
    lostCodes: true,
  })
  expect(client.install).toHaveBeenCalledTimes(2)
})

it('入口无法确认时禁止自动重试', async () => {
  const client = {
    install: vi
      .fn<() => Promise<unknown>>()
      .mockResolvedValue({ organization_id: 'o', administrator_id: 'u' }),
    bootstrap: vi.fn<() => Promise<Bootstrap>>().mockRejectedValue(new Error('offline')),
  }
  await expect(installAndCheck(client, input)).rejects.toMatchObject({
    code: 'installation_unknown',
  })
  expect(client.install).toHaveBeenCalledTimes(1)
})

it('只允许返回已实现的站内页面', () => {
  expect(safeReturn('/setup/admin')).toBe('/dashboard')
  expect(safeReturn('/setup/account')).toBe('/setup/account')
  expect(safeReturn('/inbox')).toBe('/inbox')
  for (const path of [
    '/dashboard',
    '/organization/members',
    '/organization/roles',
    '/audit',
  ] as const) {
    expect(safeReturn(path)).toBe(path)
    expect(signInPath(path)).toBe(`/sign-in?return=${encodeURIComponent(path)}`)
  }
  for (const value of ['//evil.test', '/\\evil.test', '/unknown', '/sign-in', '/setup?next=evil']) {
    expect(safeReturn(value)).toBe('/dashboard')
    expect(signInPath(value)).toBe('/sign-in?return=%2Fdashboard')
  }
  for (const value of [
    '/organization/members?next=evil',
    '/organization/members#x',
    '/organization/%6dembers',
    '/accept-invitation',
  ]) {
    expect(safeReturn(value)).toBe('/dashboard')
  }
})
