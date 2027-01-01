import { expect, test as base } from '@playwright/test'

import { ContractServer, failure } from './contract-server'

const test = base.extend<{ api: ContractServer }>({
  api: async ({ page, baseURL }, use) => {
    const api = new ContractServer()
    api.signedIn = true
    api.workspaceTabs = [{ path: '/setup/account', pinned: false }]
    api.override('POST', '/session/activity', () => ({ status: 200, json: lifetime }))
    await api.attach(page, baseURL)
    await use(api)
    expect(api.unexpected).toEqual([])
  },
})

const lifetime = { server_time: 1000, idle_expires_at: 1120, absolute_expires_at: 1600 }

test('activity requires trusted input and explicit continuation during warning', async ({
  page,
  api,
}) => {
  await page.clock.install()
  api.override('GET', '/session', () => ({
    status: 200,
    json: { ...api.session(), session_id: 'login-one', lifetime },
  }))
  api.override('POST', '/session/activity', (request) => {
    expect(request.headers()['x-session-id']).toBe('login-one')
    expect(request.postDataJSON()).toEqual({})
    return { status: 200, json: { ...lifetime, server_time: 1060, idle_expires_at: 1180 } }
  })
  await page.goto('/setup/account')
  await expect(page.getByRole('heading', { name: '个人资料' })).toBeVisible()
  await page.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }))
    window.dispatchEvent(new Event('focus'))
  })
  expect(api.calls).not.toContain('POST /api/v1/session/activity')
  await page.clock.fastForward(61_000)
  const dialog = page.getByRole('dialog', { name: '会话即将到期' })
  await expect(dialog).toBeVisible()
  if (process.env.KEYLO_SESSION_PREVIEW_DIR) {
    await page.screenshot({
      path: `${process.env.KEYLO_SESSION_PREVIEW_DIR}/timeout-warning.png`,
      animations: 'disabled',
    })
  }
  await dialog.getByRole('button', { name: '继续会话' }).focus()
  await page.keyboard.press('Tab')
  expect(api.calls).not.toContain('POST /api/v1/session/activity')
  await dialog.getByRole('button', { name: '继续会话' }).click()
  await expect(dialog).toHaveCount(0)
  expect(api.calls.filter((call) => call === 'POST /api/v1/session/activity')).toHaveLength(1)
})

test('expired session is scrubbed before server confirmation and cannot be revived by old responses', async ({
  page,
  api,
}) => {
  await page.clock.install()
  let expired = false
  api.override('GET', '/session', () =>
    expired
      ? failure(401, 'unauthenticated')
      : {
          status: 200,
          json: { ...api.session(), session_id: 'login-one', lifetime },
        },
  )
  await page.goto('/setup/account')
  await expect(page.getByRole('heading', { name: '个人资料' })).toBeVisible()
  expired = true
  await page.clock.fastForward(121_000)
  await expect(page.getByRole('button', { name: '登录', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: '个人资料' })).toHaveCount(0)
  expect(api.calls).not.toContain('POST /api/v1/session/activity')
})

test('an unobserved renewal in another tab is verified without logging it out', async ({
  page,
  api,
}) => {
  await page.clock.install()
  let renewed = false
  api.override('GET', '/session', () => ({
    status: 200,
    json: {
      ...api.session(),
      session_id: 'login-one',
      lifetime: renewed ? { ...lifetime, server_time: 1121, idle_expires_at: 1241 } : lifetime,
    },
  }))
  await page.goto('/setup/account')
  await expect(page.getByRole('heading', { name: '个人资料' })).toBeVisible()
  renewed = true
  await page.clock.fastForward(121_000)
  await expect(page.getByRole('heading', { name: '个人资料' })).toBeVisible()
  await expect
    .poll(() => api.calls.filter((call) => call === 'GET /api/v1/session').length)
    .toBeGreaterThan(1)
  expect(api.calls).not.toContain('DELETE /api/v1/session')
  expect(api.calls).not.toContain('POST /api/v1/session/activity')
})

test('cross-tab events ignore stale logouts and verify current logout without deleting a new session', async ({
  page,
  context,
  api,
}) => {
  let signedIn = true
  api.override('GET', '/session', () =>
    signedIn
      ? {
          status: 200,
          json: { ...api.session(), session_id: 'new-login', lifetime },
        }
      : failure(401, 'unauthenticated'),
  )
  await page.goto('/setup/account')
  await expect(page.getByRole('heading', { name: '个人资料' })).toBeVisible()
  const other = await context.newPage()
  await other.goto('/setup/account')
  await expect(other.getByRole('heading', { name: '个人资料' })).toBeVisible()
  async function notify(sessionId: string) {
    await other.evaluate((id) => {
      localStorage.setItem('keylo:session-event', JSON.stringify({ kind: 'logout', sessionId: id }))
      localStorage.removeItem('keylo:session-event')
    }, sessionId)
  }
  await notify('old-login')
  await expect(page.getByRole('heading', { name: '个人资料' })).toBeVisible()
  signedIn = false
  await notify('new-login')
  await expect(page.getByRole('button', { name: '登录', exact: true })).toBeVisible()
  expect(api.calls).not.toContain('DELETE /api/v1/session')
  await other.close()
})

test('platform policy requires named admin, version review and TOTP', async ({ page, api }) => {
  api.workspaceTabs = [{ path: '/parameters/platform', pinned: false }]
  api.override('GET', '/bootstrap', () => ({
    status: 200,
    json: { ...api.bootstrap(), modules: ['organization-management', 'resources'] },
  }))
  api.override('GET', '/session', () => ({
    status: 200,
    json: {
      ...api.session(),
      is_platform_admin: true,
      platform_permissions: ['platform.parameters.read', 'platform.parameters.write'],
    },
  }))
  api.override('GET', '/platform/parameters', () => ({
    status: 200,
    json: { items: [], pagination: { page: 1, page_size: 20, total: 0, total_pages: 0 } },
  }))
  let policy = {
    admin_idle_minutes: 15,
    admin_absolute_minutes: 480,
    user_idle_minutes: 30,
    user_absolute_minutes: 1440,
    version: 1,
  }
  const tag = () => `"${policy.version.toString(16).padStart(64, '0')}"`
  api.override('GET', '/platform/session-policy', () => ({
    status: 200,
    json: policy,
    headers: { ETag: tag() },
  }))
  const writes: { key?: string; match?: string; proof?: string }[] = []
  api.override('PUT', '/platform/session-policy', (request) => {
    const headers = request.headers()
    writes.push({
      key: headers['idempotency-key'],
      match: headers['if-match'],
      proof: headers['x-step-up-proof'],
    })
    if (writes.length === 1) {
      policy = { ...policy, version: 2, user_idle_minutes: 40 }
      return failure(412, 'version_conflict')
    }
    if (!headers['x-step-up-proof']) {
      return failure(428, 'step_up_required', { verification_id: 'verify-one' })
    }
    const input = request.postDataJSON() as Omit<typeof policy, 'version'>
    policy = { ...input, version: 3 }
    return { status: 200, json: policy, headers: { ETag: tag() } }
  })
  api.override('POST', '/session/step-up', () => ({
    status: 200,
    json: { proof: 'test-proof', expires_in: 300 },
  }))
  await page.goto('/parameters/platform')
  await page.getByRole('button', { name: '查看详情', exact: true }).click()
  await expect(page.getByLabel('管理员空闲时限')).toHaveValue('15')
  if (process.env.KEYLO_SESSION_PREVIEW_DIR) {
    await page.screenshot({
      path: `${process.env.KEYLO_SESSION_PREVIEW_DIR}/policy-preview.png`,
      animations: 'disabled',
    })
  }
  await expect(page.getByRole('button', { name: '保存', exact: true })).toBeDisabled()
  await page.getByLabel('管理员空闲时限').fill('20')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.getByRole('button', { name: '确认已核对最新版本' }).click()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('验证码').fill('123456')
  await dialog.getByRole('button', { name: '完成验证' }).click()
  await expect(page.getByText('会话安全策略已保存。新登录将使用新策略。')).toBeVisible()
  expect(writes).toHaveLength(3)
  expect(writes[1]?.key).toBe(writes[2]?.key)
  expect(writes[1]?.match).toBe(writes[2]?.match)
  expect(writes[2]?.proof).toBe('test-proof')
})

test('failed continuation keeps the warning and permits an immediate retry', async ({
  page,
  api,
}) => {
  await page.clock.install()
  api.override('GET', '/session', () => ({
    status: 200,
    json: { ...api.session(), session_id: 'login-one', lifetime },
  }))
  let attempts = 0
  api.override('POST', '/session/activity', () =>
    ++attempts === 1
      ? failure(503, 'unavailable')
      : { status: 200, json: { ...lifetime, server_time: 1061, idle_expires_at: 1181 } },
  )
  await page.goto('/setup/account')
  await expect(page.getByRole('heading', { name: '个人资料' })).toBeVisible()
  await page.clock.fastForward(61_000)
  const dialog = page.getByRole('dialog', { name: '会话即将到期' })
  await dialog.getByRole('button', { name: '继续会话' }).click()
  await expect(dialog.getByRole('alert')).toBeVisible()
  await dialog.getByRole('button', { name: '继续会话' }).click()
  await expect(dialog).toHaveCount(0)
  expect(attempts).toBe(2)
})

test('organization switching retains the login identifier and uses the new context', async ({
  page,
  api,
}) => {
  api.override('GET', '/session', () => ({
    status: 200,
    json: { ...api.session(), session_id: 'login-one', lifetime },
  }))
  api.override('PUT', '/session/organization', (request) => {
    api.selected = (request.postDataJSON() as { organization_id: string }).organization_id
    return { status: 200, json: { ...api.session(), session_id: 'login-one', lifetime } }
  })
  await page.goto('/setup/account')
  await expect(page.getByRole('heading', { name: '个人资料' })).toBeVisible()
  await page.getByLabel('当前组织').selectOption('org-second')
  await page.getByRole('button', { name: '切换组织' }).click()
  await expect(page.getByLabel('当前组织')).toHaveValue('org-second')
  expect(api.selected).toBe('org-second')
  expect(api.calls.filter((call) => call === 'PUT /api/v1/session/organization')).toHaveLength(1)
})
