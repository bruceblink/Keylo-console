import { expect, test as base, type Page } from '@playwright/test'

import { ContractServer, failure } from './contract-server'

const id = '8c49ead6-28e4-4f70-8625-1681e15e9493'
const test = base.extend<{ api: ContractServer }>({
  api: async ({ page, baseURL }, use) => {
    const api = new ContractServer()
    await api.attach(page, baseURL)
    await use(api)
    expect(api.unexpected).toEqual([])
  },
})

async function open(page: Page) {
  await page.goto('/sign-in')
  await page.getByLabel('用户名', { exact: true }).fill('synthetic-user')
  await page.getByLabel('密码', { exact: true }).fill('Synthetic1!')
  await page.getByRole('button', { name: '登录', exact: true }).click()
  await page.goto('/setup/account')
  await page.getByRole('heading', { name: '本人邮箱与密码恢复' }).waitFor()
}

test('邮箱绑定、复验、重发和取消使用本人会话', async ({ page, api }) => {
  api.override('GET', '/bootstrap', () => ({
    status: 200,
    json: { ...api.bootstrap(), account_email_enabled: true },
  }))
  api.override('GET', '/account/totp', () => ({
    status: 200,
    json: { enabled: true, required: false, available: true },
  }))
  let state = {
    email: 'user@keylo.invalid',
    email_verified: false,
    recovery_eligible: false,
    available: true,
    pending: null as null | { id: string; email: string; expires_at: string },
  }
  api.override('GET', '/account/email', () => ({ status: 200, json: state }))
  api.override('POST', '/account/email/requests', (request) => {
    expect(request.postDataJSON()).toEqual({
      email: 'user@example.test',
      password: 'Synthetic1!',
      code: '123456',
    })
    state = {
      ...state,
      pending: { id, email: 'user@example.test', expires_at: '2099-01-01T00:00:00Z' },
    }
    return { status: 202, json: state }
  })
  api.override('POST', `/account/email/requests/${id}/resend`, (request) => {
    expect(request.postDataJSON()).toEqual({ password: 'Synthetic1!', code: '654321' })
    return { status: 202, json: state }
  })
  api.override('DELETE', `/account/email/requests/${id}`, () => {
    state = { ...state, pending: null }
    return { status: 204, json: undefined }
  })
  await open(page)
  await page.getByText('尚未绑定真实邮箱。').waitFor()
  await page.setViewportSize({ width: 375, height: 800 })
  await page.getByRole('button', { name: '绑定或重新验证邮箱' }).press('Enter')
  await page.getByLabel('邮箱地址').fill('user@example.test')
  await page.getByLabel('当前密码').fill('Synthetic1!')
  await page.getByLabel('验证码', { exact: true }).fill('123456')
  await page.getByRole('button', { name: '发送验证链接' }).click()
  await page.getByText(/待验证邮箱 user@example.test/).waitFor()
  await page.getByRole('button', { name: '重新发送链接' }).click()
  await page.getByLabel('当前密码').fill('Synthetic1!')
  await page.getByLabel('验证码', { exact: true }).fill('654321')
  await page.getByRole('button', { name: '重新发送链接' }).click()
  await page.getByText('验证链接已发送。请在当前浏览器打开邮件链接并确认。').waitFor()
  await page.getByRole('button', { name: '取消待验证请求' }).click()
  await page.getByText('待验证请求已取消。').waitFor()
  expect(state.pending).toBeNull()
})

test('邮箱服务失败保留账号页面并允许重试', async ({ page, api }) => {
  let failed = true
  api.override('GET', '/bootstrap', () => ({
    status: 200,
    json: { ...api.bootstrap(), account_email_enabled: true },
  }))
  api.override('GET', '/account/totp', () => ({
    status: 200,
    json: { enabled: false, required: false, available: true },
  }))
  api.override('GET', '/account/email', () =>
    failed
      ? failure(503, 'email_unavailable')
      : {
          status: 200,
          json: {
            email: 'user@example.test',
            email_verified: true,
            recovery_eligible: true,
            available: true,
            pending: null,
          },
        },
  )
  await open(page)
  await page.getByRole('alert').last().waitFor()
  failed = false
  await page.getByRole('button', { name: '重试', exact: true }).click()
  await page.getByText('邮箱已验证，可用于恢复密码。').waitFor()
})
