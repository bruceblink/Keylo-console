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
import { required, requireStatus, responseFor } from './real-org-browser'

type Account = { id: string; name: string; status: 'active' | 'disabled' }
type Change = { operation: string; version: string }

async function openTarget(page: Page) {
  const name = required('KEYLO_E2E_MEMBER_USERNAME')
  await page.goto('/platform/accounts')
  const search = page.getByRole('textbox', { name: '搜索账号' })
  await search.fill(name)
  const response = await responseFor(page, 'GET', '/platform/accounts', () => search.press('Enter'))
  requireStatus(response, 200)
  const { items } = await readJson<{ items: Account[] }>(response)
  const account = items.find((item) => item.name === name)
  if (!account || account.status !== 'active') {
    throw new Error('测试成员账号不可用')
  }
  const detail = await responseFor(
    page,
    'GET',
    `/platform/accounts/${encodeURIComponent(account.id)}`,
    () => page.getByRole('button', { name: `查看账号详情 ${name}`, exact: true }).press('Enter'),
  )
  requireStatus(detail, 200)
  if (!/^"[0-9a-f]{64}"$/.test(detail.headers().etag)) {
    throw new Error('账号详情缺少强版本')
  }
  const drawer = page.getByRole('dialog', { name: '账号详情' })
  await expect(drawer.getByText(account.id, { exact: true })).toBeVisible()
  return { account, drawer }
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
    const { account, drawer } = await openTarget(page)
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
