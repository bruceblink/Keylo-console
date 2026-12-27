import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'

import { expect, test, type Page } from '@playwright/test'

const fields = new URLSearchParams({
  response_type: 'code',
  client_id: 'example-client',
  redirect_uri: 'http://localhost:5173/oidc/callback-test',
  scope: 'openid profile',
  state: 'test-state',
  nonce: 'test-nonce',
  code_challenge: 'test-challenge',
  code_challenge_method: 'S256',
})

async function blockConsoleSession(page: Page) {
  let calls = 0
  await page.route('**/api/v1/**', (route) => {
    calls++
    return route.abort()
  })
  return () => calls
}

async function switchLanguages(page: Page) {
  await page.getByRole('button', { name: '切换语言' }).click()
  await page.getByRole('menuitem', { name: 'English' }).click()
  await expect(page.getByRole('button', { name: 'Switch language' })).toBeVisible()
  await page.getByRole('button', { name: 'Switch language' }).click()
  await page.getByRole('menuitem', { name: '简体中文' }).click()
  await expect(page.getByRole('button', { name: '切换语言' })).toBeVisible()
}

test('public OIDC login requires an explicit consent decision', async ({ page }) => {
  const password = `Aa1!${randomUUID()}`
  const sessionCalls = await blockConsoleSession(page)
  const calls: { path: string; method: string; body: string; accept: string }[] = []
  let login = 0
  await page.route(/\/v1\/oidc\/(authorize|login|consent)(?:\?|$)/, async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    calls.push({
      path,
      method: request.method(),
      body: request.postData() ?? '',
      accept: request.headers().accept,
    })
    if (path === '/v1/oidc/authorize') {
      await route.fulfill({
        json: { step: 'login', client_name: 'Example client', scope: 'openid profile' },
      })
    } else if (path === '/v1/oidc/login') {
      login++
      await route.fulfill(
        login === 1
          ? { status: 401, json: { error: 'wrong_credentials' } }
          : { json: { step: 'consent', client_name: 'Example client', scope: 'openid profile' } },
      )
    } else {
      await route.fulfill({ status: 303, headers: { location: '/oidc/callback-test' } })
    }
  })
  await page.route('**/oidc/callback-test', (route) =>
    route.fulfill({ contentType: 'text/plain', body: 'callback' }),
  )
  await page.goto(`/oidc/authorize#${fields}`)
  await expect(page.getByRole('heading', { name: '授权应用' })).toBeVisible()
  await expect(page).toHaveURL(/\/oidc\/authorize$/)
  await switchLanguages(page)
  await page.getByLabel('用户名').fill('synthetic-user')
  await page.getByLabel('密码', { exact: true }).fill(password)
  await page.getByRole('button', { name: '登录', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('用户名或密码错误。')
  await expect(page.getByLabel('密码', { exact: true })).toHaveValue('')
  await page.getByLabel('密码', { exact: true }).fill(password)
  await page.getByRole('button', { name: '登录', exact: true }).click()
  await expect(page.getByRole('button', { name: '同意授权' })).toBeVisible()
  expect(calls.filter((call) => call.path === '/v1/oidc/consent')).toHaveLength(0)
  await page.getByRole('button', { name: '拒绝' }).click()
  await expect(page).toHaveURL(/\/oidc\/callback-test$/)
  const consent = calls.find((call) => call.path === '/v1/oidc/consent')
  expect(consent?.method).toBe('POST')
  expect([...new URLSearchParams(consent?.body)]).toEqual([...fields, ['decision', 'deny']])
  const loginBody = new URLSearchParams(calls.find((call) => call.path === '/v1/oidc/login')?.body)
  expect(loginBody.get('password') === password).toBe(true)
  expect(loginBody.get('username')).toBe('synthetic-user')
  expect(loginBody.get('client_id')).toBe('example-client')
  expect(calls.find((call) => call.path === '/v1/oidc/authorize')?.accept).toContain(
    'application/json',
  )
  expect(sessionCalls()).toBe(0)
})

test('public recovery requests and confirmation use only their designated APIs', async ({
  page,
}) => {
  const password = `Aa1!${randomUUID()}`
  const resetToken = randomUUID()
  const emailToken = randomUUID()
  const sessionCalls = await blockConsoleSession(page)
  const calls: { path: string; body: unknown }[] = []
  await page.route(
    /\/v1\/auth\/(password-reset\/(request|confirm)|email-verification\/confirm)$/,
    async (route) => {
      const request = route.request()
      calls.push({ path: new URL(request.url()).pathname, body: request.postDataJSON() })
      const path = new URL(request.url()).pathname
      const data = path.endsWith('/request')
        ? { status: 'accepted' }
        : path.endsWith('/password-reset/confirm')
          ? { password_reset: true, password_change_required: true }
          : { email_verified: true }
      await route.fulfill({ json: { success: true, data } })
    },
  )
  await page.goto('/account/password-reset')
  await page.getByLabel('邮箱或用户名').fill('synthetic@example.test')
  await page.getByRole('button', { name: '发送恢复邮件' }).click()
  await expect(page.getByRole('status')).toHaveText('恢复邮件申请已提交，请检查收件箱。')
  await page.goto(`/account/password-reset#token=${resetToken}`)
  await expect(page).toHaveURL(/\/account\/password-reset$/)
  await switchLanguages(page)
  await page.getByLabel('新密码').fill(password)
  await page.getByRole('button', { name: '更新密码' }).click()
  await expect(page.getByRole('status')).toHaveText('密码已更新，请使用新密码登录。')
  await page.goto(`/account/email-verification#token=${emailToken}`)
  await expect(page).toHaveURL(/\/account\/email-verification$/)
  await expect(page.getByRole('button', { name: '验证邮箱' })).toBeVisible()
  expect(calls).toHaveLength(2)
  await page.getByRole('button', { name: '验证邮箱' }).click()
  await expect(page.getByRole('status')).toHaveText('邮箱已验证。')
  expect(
    isDeepStrictEqual(calls, [
      { path: '/v1/auth/password-reset/request', body: { identifier: 'synthetic@example.test' } },
      {
        path: '/v1/auth/password-reset/confirm',
        body: { token: resetToken, new_password: password },
      },
      { path: '/v1/auth/email-verification/confirm', body: { token: emailToken } },
    ]),
  ).toBe(true)
  expect(sessionCalls()).toBe(0)
})

test('invalid public links never submit or initialize the console session', async ({ page }) => {
  const sessionCalls = await blockConsoleSession(page)
  let calls = 0
  await page.route(/\/v1\/(oidc|auth)\//, (route) => {
    calls++
    return route.abort()
  })
  await page.goto('/account/email-verification#token=one&token=two')
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page).toHaveURL(/\/account\/email-verification$/)
  await page.goto(`/oidc/authorize#${fields}&username=other`)
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page).toHaveURL(/\/oidc\/authorize$/)
  expect(calls).toBe(0)
  expect(sessionCalls()).toBe(0)
})
