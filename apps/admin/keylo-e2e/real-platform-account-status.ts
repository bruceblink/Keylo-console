import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import {
  expect,
  test,
  type Browser,
  type Page,
  type Request,
  type Response,
  type TestInfo,
} from '@playwright/test'

import { readJson } from './organization-response'
import { businessLogin, withBusinessPage } from './real-business-browser'
import { operationId, required, requireStatus, responseFor } from './real-org-browser'

type Account = { id: string; name: string; status: 'active' | 'disabled' }
type Change = { operation: string; version: string }

async function openTarget(page: Page, name: string) {
  await page.goto('/platform/accounts')
  const search = page.getByRole('searchbox', { name: '搜索账号' })
  await search.fill(name)
  const response = await responseFor(page, 'GET', '/platform/accounts', () => search.press('Enter'))
  requireStatus(response, 200)
  const { items } = await readJson<{ items: Account[] }>(response)
  const account = items.find((item) => item.name === name)
  if (!account || account.status !== 'active') {
    throw new Error('测试账号不可用')
  }
  const detail = await responseFor(
    page,
    'GET',
    `/platform/accounts/${encodeURIComponent(account.id)}`,
    () => page.getByRole('button', { name: `查看账号详情 ${name}`, exact: true }).press('Enter'),
  )
  requireStatus(detail, 200)
  const etag = detail.headers().etag
  if (!/^"[0-9a-f]{64}"$/.test(etag)) {
    throw new Error('账号详情缺少强版本')
  }
  const drawer = page.getByRole('dialog', { name: '账号详情' })
  await expect(drawer.getByText(account.id, { exact: true })).toBeVisible()
  return { account, drawer, etag }
}

function checkChange(response: Response, status: Account['status']): Change {
  requireStatus(response, 200)
  const request = response.request()
  const headers = request.headers()
  const version = headers['if-match']
  const operation = headers['idempotency-key']
  const updated = response.headers().etag
  if (
    !/^"[0-9a-f]{64}"$/.test(version) ||
    !/^"[0-9a-f]{64}"$/.test(updated) ||
    !operation ||
    updated === version ||
    request.postDataJSON().status !== status
  ) {
    throw new Error('账号变更请求或版本无效')
  }
  return { operation, version }
}

async function changeStatus(page: Page, status: Account['status'], id: string) {
  const drawer = page.getByRole('dialog', { name: '账号详情' })
  const disable = status === 'disabled'
  await drawer.getByRole('button', { name: disable ? '停用账号' : '启用账号' }).click()
  const confirm = drawer.getByRole('button', { name: disable ? '确认停用' : '确认启用' })
  await expect(confirm).toBeVisible()
  const response = await responseFor(
    page,
    'PUT',
    `/platform/accounts/${encodeURIComponent(id)}/status`,
    () => confirm.click(),
  )
  const change = checkChange(response, status)
  const updated = await readJson<Account>(response)
  if (updated.id !== id || updated.status !== status) {
    throw new Error('账号变更响应与请求不一致')
  }
  await expect(
    drawer.getByRole('button', { name: disable ? '启用账号' : '停用账号' }),
  ).toBeVisible()
  return change
}

async function auditChange(page: Page, id: string, operation: string, action: string) {
  const response = await page.request.get('/api/v1/platform/audit-events', {
    params: { operation_id: operation },
  })
  requireStatus(response, 200)
  const { items } = await readJson<{
    items: { action: string; target_id: string; operation_id: string }[]
  }>(response)
  if (
    !items.some(
      (item) => item.action === action && item.target_id === id && item.operation_id === operation,
    )
  ) {
    throw new Error('账号变更审计缺失')
  }
  const receipt = await page.request.get(`/api/v1/operations/${operation}`)
  expect(receipt.status()).toBe(200)
  const result = await readJson<{ status: string; resource_id: string }>(receipt)
  if (result.status !== 'completed' || result.resource_id !== id) {
    throw new Error('账号变更回执不一致')
  }
}

// 只恢复本轮已核对名称和 ID 的合成成员。正常流程通过页面完成。
async function restoreIfNeeded(page: Page, account: Account) {
  const path = `/api/v1/platform/accounts/${encodeURIComponent(account.id)}`
  const detail = await page.request.get(path)
  expect(detail.status()).toBe(200)
  const current = await readJson<Account>(detail)
  if (current.id !== account.id || current.name !== account.name) {
    throw new Error('测试账号不一致')
  }
  if (current.status === 'active') {
    return
  }
  const session = await page.request.get('/api/v1/session')
  expect(session.status()).toBe(200)
  const { csrf_token } = await readJson<{ csrf_token: string }>(session)
  const version = detail.headers().etag
  if (!csrf_token || !/^"[0-9a-f]{64}"$/.test(version)) {
    throw new Error('无法恢复测试账号')
  }
  const response = await page.request.put(`${path}/status`, {
    headers: {
      Origin: new URL(page.url()).origin,
      'X-CSRF-Token': csrf_token,
      'If-Match': version,
      'Idempotency-Key': randomUUID(),
    },
    data: { status: 'active' },
  })
  expect(response.status()).toBe(200)
}

async function capture(page: Page, info: TestInfo, name: string) {
  await mkdir(info.project.outputDir, { recursive: true })
  const path = join(info.project.outputDir, name)
  await page.screenshot({ path, animations: 'disabled' })
  await info.attach(name, { path, contentType: 'image/png' })
}

async function exercise(
  browser: Browser,
  baseURL: string | undefined,
  member: Page,
  info: TestInfo,
) {
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'platform')
    const { account, drawer } = await openTarget(page, required('KEYLO_E2E_MEMBER_USERNAME'))
    try {
      let writes = 0
      const observe = (request: Request) => {
        if (request.method() === 'PUT' && new URL(request.url()).pathname.endsWith('/status')) {
          writes++
        }
      }
      page.on('request', observe)
      await page.setViewportSize({ width: 320, height: 800 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      )
      await expect(drawer.getByRole('button', { name: '停用账号' })).toBeVisible()
      await drawer.getByRole('button', { name: '停用账号' }).click()
      await expect(drawer.getByRole('button', { name: '确认停用' })).toBeVisible()
      await expect(
        drawer.getByText(
          '停用后将注销该账号的现有会话和待完成的验证。重新启用后，旧会话仍然失效。',
        ),
      ).toBeVisible()
      await capture(page, info, 'platform-account-disable-320.png')
      await drawer.getByRole('button', { name: '取消' }).click()
      await page.setViewportSize({ width: 1647, height: 900 })
      await drawer.getByRole('button', { name: '停用账号' }).click()
      await capture(page, info, 'platform-account-disable-desktop.png')
      await drawer.getByRole('button', { name: '取消' }).click()
      page.off('request', observe)
      if (writes !== 0) {
        throw new Error('取消确认时发生了账号写入')
      }
      const disabled = await changeStatus(page, 'disabled', account.id)
      await auditChange(page, account.id, disabled.operation, 'account.disable')
      expect((await member.request.get('/api/v1/session')).status()).toBe(401)
      const enabled = await changeStatus(page, 'active', account.id)
      if (enabled.operation === disabled.operation || enabled.version === disabled.version) {
        throw new Error('两次账号变更复用了操作或版本')
      }
      await auditChange(page, account.id, enabled.operation, 'account.enable')
      expect((await member.request.get('/api/v1/session')).status()).toBe(401)
      await capture(page, info, 'platform-account-enabled-desktop.png')
      await page.setViewportSize({ width: 320, height: 800 })
      await expect(drawer.getByRole('button', { name: '停用账号' })).toBeVisible()
      await capture(page, info, 'platform-account-enabled-320.png')
      await withBusinessPage(browser, baseURL, (fresh) => businessLogin(fresh, 'member'))
    } finally {
      await restoreIfNeeded(page, account)
    }
  })
}

test('real platform account status revokes sessions and records audit', async ({
  browser,
  baseURL,
}, info) => {
  test.skip(process.env.KEYLO_E2E_PLATFORM_ACCOUNTS !== '1', '需要隔离库的平台账号测试入口')
  test.setTimeout(300_000)
  await withBusinessPage(browser, baseURL, async (member) => {
    await businessLogin(member, 'member')
    const session = await member.request.get('/api/v1/session')
    if (session.status() !== 200) {
      throw new Error('测试成员会话不可用')
    }
    await exercise(browser, baseURL, member, info)
  })
})

type TestSession = {
  user: { id: string }
  permissions: string[]
  platform_permissions: string[]
}

async function readSession(page: Page): Promise<TestSession> {
  const response = await page.request.get('/api/v1/session')
  expect(response.status()).toBe(200)
  return await readJson<TestSession>(response)
}

// 通过平台审计关联失败请求、账号和回执。失败回执不包含资源 ID。
async function checkLastAdminAudit(
  page: Page,
  operation: string,
  target: string,
  actor: string,
  requestId: string,
) {
  const response = await page.request.get('/api/v1/platform/audit-events', {
    params: { operation_id: operation },
  })
  expect(response.status()).toBe(200)
  const { items } = await readJson<{
    items: {
      operation_id: string
      actor_id: string
      target_id: string
      target_type: string
      action: string
      result: string
      request_id: string
    }[]
  }>(response)
  const event = items[0]
  if (
    items.length !== 1 ||
    event.operation_id !== operation ||
    event.actor_id !== actor ||
    event.target_id !== target ||
    event.target_type !== 'account' ||
    event.action !== 'account.disable' ||
    event.result !== 'failed' ||
    event.request_id !== requestId
  ) {
    throw new Error('停用失败审计与请求不一致')
  }
  const receipt = await page.request.get(`/api/v1/operations/${operation}`)
  expect(receipt.status()).toBe(200)
  const result = await readJson<{
    operation_id: string
    status: string
    error: { code: string; request_id: string }
  }>(receipt)
  if (
    result.operation_id !== operation ||
    result.status !== 'failed' ||
    result.error.code !== 'last_admin' ||
    result.error.request_id !== requestId
  ) {
    throw new Error('停用失败回执与请求不一致')
  }
}

async function denyLastAdmin(page: Page, target: Page, targetId: string) {
  await businessLogin(page, 'platform')
  const actor = await readSession(page)
  if (
    actor.user.id === targetId ||
    actor.permissions.length !== 0 ||
    !actor.platform_permissions.includes('platform.accounts.read') ||
    !actor.platform_permissions.includes('platform.accounts.write') ||
    !actor.platform_permissions.includes('platform.audit.read')
  ) {
    throw new Error('平台测试账号权限不符合预期')
  }
  const { account, drawer, etag } = await openTarget(page, required('KEYLO_E2E_USERNAME'))
  if (account.id !== targetId) {
    throw new Error('组织管理员账号与登录会话不一致')
  }
  let writes = 0
  const observe = (request: Request) => {
    if (request.method() === 'PUT' && new URL(request.url()).pathname.endsWith('/status')) {
      writes++
    }
  }
  page.on('request', observe)
  try {
    await drawer.getByRole('button', { name: '停用账号' }).click()
    const confirm = drawer.getByRole('button', { name: '确认停用' })
    await expect(confirm).toBeVisible()
    const response = await responseFor(
      page,
      'PUT',
      `/platform/accounts/${encodeURIComponent(account.id)}/status`,
      () => confirm.click(),
    )
    requireStatus(response, 409)
    const error = await readJson<{ code: string; request_id: string }>(response)
    const request = response.request()
    const headers = request.headers()
    const operation = operationId(response)
    if (
      error.code !== 'last_admin' ||
      !error.request_id ||
      headers['if-match'] !== etag ||
      headers['x-step-up-proof'] ||
      request.postDataJSON().status !== 'disabled'
    ) {
      throw new Error('最后管理员停用请求不符合预期')
    }
    await expect(
      drawer.getByText('必须保留至少一名可登录的组织管理员。', { exact: true }),
    ).toBeVisible()
    const detail = await page.request.get(
      `/api/v1/platform/accounts/${encodeURIComponent(account.id)}`,
    )
    expect(detail.status()).toBe(200)
    const current = await readJson<Account>(detail)
    if (
      current.id !== account.id ||
      current.name !== account.name ||
      current.status !== 'active' ||
      detail.headers().etag !== etag
    ) {
      throw new Error('最后管理员账号状态或版本发生变化')
    }
    const session = await readSession(target)
    if (
      session.user.id !== targetId ||
      !session.permissions.includes('organization.members.roles.write')
    ) {
      throw new Error('组织管理员现有会话或权限发生变化')
    }
    await checkLastAdminAudit(page, operation, account.id, actor.user.id, error.request_id)
    if (writes !== 1) {
      throw new Error('停用请求次数不符合预期')
    }
  } finally {
    page.off('request', observe)
    await restoreIfNeeded(page, account)
  }
}

test('real platform account disable preserves the last organization administrator', async ({
  browser,
  baseURL,
}) => {
  test.skip(process.env.KEYLO_E2E_LAST_ADMIN_ACCOUNT !== '1', '需要隔离库的最后管理员测试入口')
  test.setTimeout(300_000)
  await withBusinessPage(browser, baseURL, async (target) => {
    const login = { pending: false, verified: false }
    const observe = (response: Response) => {
      if (
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/api/v1/session' &&
        response.status() === 202
      ) {
        login.pending = true
      }
      if (
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/api/v1/session/verification' &&
        response.status() === 200
      ) {
        login.verified = true
      }
    }
    target.on('response', observe)
    try {
      await businessLogin(target, 'admin')
    } finally {
      target.off('response', observe)
    }
    if (!login.pending || !login.verified) {
      throw new Error('组织管理员未完成多因素登录')
    }
    const session = await readSession(target)
    if (!session.permissions.includes('organization.members.roles.write')) {
      throw new Error('组织管理员权限不可用')
    }
    await withBusinessPage(browser, baseURL, (page) => denyLastAdmin(page, target, session.user.id))
  })
})
