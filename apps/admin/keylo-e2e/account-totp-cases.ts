import { expect, test as base } from '@playwright/test'

import { ContractServer } from './contract-server'

const test = base.extend<{ api: ContractServer }>({
  api: async ({ page, baseURL }, use) => {
    const api = new ContractServer()
    api.signedIn = true
    api.workspaceTabs = [{ path: '/setup/account', pinned: false }]
    await api.attach(page, baseURL)
    await use(api)
    expect(api.unexpected).toEqual([])
  },
})

test('个人验证器按需绑定、重新登录并停用', async ({ page, api }) => {
  await page.setViewportSize({ width: 320, height: 760 })
  await page.emulateMedia({ colorScheme: 'dark' })
  let enabled = false
  api.override('GET', '/account/totp', () => ({
    status: 200,
    json: { enabled, required: false, available: true },
  }))
  api.override('POST', '/account/totp/enroll', (request) => {
    expect(request.postDataJSON()).toEqual({ password: 'test-password' })
    return {
      status: 200,
      json: {
        enrollment_id: 'a'.repeat(43),
        secret: 'JBSWY3DPEHPK3PXP',
        provisioning_uri: 'otpauth://totp/Keylo:test?secret=JBSWY3DPEHPK3PXP',
        expires_at: new Date(Date.now() + 300_000).toISOString(),
      },
    }
  })
  api.override('POST', '/account/totp/verify', (request) => {
    expect(request.postDataJSON()).toEqual({ enrollment_id: 'a'.repeat(43), code: '123456' })
    enabled = true
    api.signedIn = false
    return { status: 200, json: { enabled: true } }
  })
  api.override('POST', '/session', () => {
    if (enabled) {
      return { status: 202, json: { verification_id: 'login-verification', method: 'totp' } }
    }
    api.signedIn = true
    return { status: 200, json: api.session() }
  })
  api.override('POST', '/session/verification', () => {
    api.signedIn = true
    return { status: 200, json: api.session() }
  })
  api.override('POST', '/account/totp/disable', (request) => {
    expect(request.postDataJSON()).toEqual({ password: 'test-password', code: '654321' })
    enabled = false
    api.signedIn = false
    return { status: 200, json: { enabled: false } }
  })
  await page.goto('/setup/account')
  await expect(page.getByRole('heading', { name: '验证器管理' })).toBeVisible()
  expect(api.calls).not.toContain('GET /api/v1/account/totp')
  await page.getByRole('button', { name: '管理验证器' }).click()
  await page.getByLabel('当前密码').fill('test-password')
  await page.getByRole('button', { name: '生成绑定信息' }).click()
  await expect(page.getByRole('img', { name: '两步验证二维码' })).toBeVisible()
  await page.getByLabel('验证码', { exact: true }).fill('123456')
  await page.getByRole('button', { name: '验证并启用' }).click()
  await expect(page.getByRole('button', { name: '登录', exact: true })).toBeVisible()
  await expect(page.getByText('已启用双因素认证，请使用密码和新的验证码重新登录。')).toBeVisible()
  await page.getByLabel('用户名', { exact: true }).fill('test-user')
  await page.getByLabel('密码', { exact: true }).fill('test-password')
  await page.getByRole('button', { name: '登录', exact: true }).click()
  await page.getByLabel('验证码', { exact: true }).fill('234567')
  await page.getByRole('button', { name: '验证并登录' }).click()
  await page.goto('/setup/account')
  await page.getByRole('button', { name: '管理验证器' }).click()
  await page.getByLabel('当前密码').fill('test-password')
  await page.getByLabel('验证码', { exact: true }).fill('654321')
  await page.getByRole('button', { name: '停用验证器' }).click()
  await expect(page.getByRole('button', { name: '登录', exact: true })).toBeVisible()
  await expect(page.getByText('已停用验证器，请使用密码重新登录。')).toBeVisible()
  expect(enabled).toBe(false)
  await page.getByLabel('用户名', { exact: true }).fill('test-user')
  await page.getByLabel('密码', { exact: true }).fill('test-password')
  await page.getByRole('button', { name: '登录', exact: true }).click()
  await expect(page.getByRole('button', { name: '管理验证器' })).toBeVisible()
  await page.getByRole('button', { name: '管理验证器' }).click()
  await expect(page.getByText('验证器已停用。')).toBeVisible()
})
