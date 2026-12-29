import { expect, test, type Page, type Response } from '@playwright/test'

import { readJson } from './organization-response'
import { businessLogin, businessWrite, withBusinessPage } from './real-business-browser'
import { required, requireStatus, responseFor } from './real-org-browser'

type Source = {
  id: string
  name: string
  display_name: string
  source_type: string
  active: boolean
}
const path = '/platform/identity-sources'

async function openSource(page: Page) {
  const name = required('KEYLO_E2E_IDENTITY_SOURCE_TARGET')
  await page.goto(path)
  const search = page.getByRole('textbox', { name: '按名称或显示名称搜索' })
  await search.fill(name)
  const list = await responseFor(page, 'GET', path, () => search.press('Enter'))
  requireStatus(list, 200)
  const { items } = await readJson<{ items: Source[] }>(list)
  const source = items.find((item) => item.name === name)
  if (!source || !source.active || source.source_type !== 'oidc_upstream') {
    throw new Error('合成上游身份源不可用')
  }
  const detail = await responseFor(page, 'GET', `${path}/${encodeURIComponent(source.id)}`, () =>
    page.getByRole('button', { name: `查看身份源详情 ${name}`, exact: true }).press('Enter'),
  )
  requireStatus(detail, 200)
  expect(detail.headers().etag).toMatch(/^"[0-9a-f]{64}"$/)
  const drawer = page.getByRole('dialog', { name: '身份源详情' })
  await expect(drawer.getByText(source.id, { exact: true })).toBeVisible()
  return { source, drawer }
}

function checkChange(response: Response, id: string, active: boolean) {
  const request = response.request()
  const headers = request.headers()
  const version = headers['if-match']
  const updated = response.headers().etag
  const operation = headers['idempotency-key']
  if (
    !/^"[0-9a-f]{64}"$/.test(version) ||
    !/^"[0-9a-f]{64}"$/.test(updated) ||
    version === updated ||
    !operation ||
    !headers['x-step-up-proof'] ||
    !Object.keys(request.postDataJSON()).every((key) => key === 'active') ||
    request.postDataJSON().active !== active
  ) {
    throw new Error('身份源变更请求或版本无效')
  }
  return { operation, version, id }
}

async function change(page: Page, id: string, active: boolean) {
  const drawer = page.getByRole('dialog', { name: '身份源详情' })
  await drawer.getByRole('button', { name: active ? '启用身份源' : '停用身份源' }).click()
  const response = await businessWrite(
    page,
    'PUT',
    `${path}/${encodeURIComponent(id)}/status`,
    200,
    () => drawer.getByRole('button', { name: active ? '确认启用' : '确认停用' }).click(),
    true,
  )
  const result = checkChange(response, id, active)
  const source = await readJson<Source>(response)
  if (source.id !== id || source.active !== active || Object.keys(source).length !== 5) {
    throw new Error('身份源响应与请求不一致')
  }
  await expect(
    drawer.getByRole('button', { name: active ? '停用身份源' : '启用身份源' }),
  ).toBeVisible()
  return result
}

async function audit(page: Page, id: string, operation: string, action: string) {
  const events = await page.request.get('/api/v1/platform/audit-events', {
    params: { operation_id: operation },
  })
  requireStatus(events, 200)
  const { items } = await readJson<{
    items: { action: string; target_type: string; target_id: string; operation_id: string }[]
  }>(events)
  if (
    !items.some(
      (item) =>
        item.action === action &&
        item.target_type === 'identity_source' &&
        item.target_id === id &&
        item.operation_id === operation,
    )
  ) {
    throw new Error('身份源变更审计缺失')
  }
  const receipt = await page.request.get(`/api/v1/operations/${operation}`)
  requireStatus(receipt, 200)
  const result = await readJson<{ status: string; resource_id: string }>(receipt)
  if (result.status !== 'completed' || result.resource_id !== id) {
    throw new Error('身份源变更回执不一致')
  }
}

async function restoreSource(page: Page, source: Source) {
  // 写入响应失败时也检查已确认的合成源，必要时通过页面恢复。
  const response = await page.request.get(`/api/v1${path}/${encodeURIComponent(source.id)}`)
  requireStatus(response, 200)
  const current = await readJson<Source>(response)
  if (current.id !== source.id || current.name !== source.name) {
    throw new Error('测试身份源不一致')
  }
  if (!current.active) {
    await change(page, source.id, true)
  }
}

test('real platform identity source status requires TOTP and records audit', async ({
  browser,
  baseURL,
}) => {
  test.skip(
    process.env.KEYLO_E2E_PLATFORM_IDENTITY_SOURCE_STATUS !== '1',
    '需要隔离库的平台身份源测试入口',
  )
  test.setTimeout(300_000)
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'platform')
    const { source, drawer } = await openSource(page)
    await page.setViewportSize({ width: 320, height: 800 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await drawer.getByRole('button', { name: '停用身份源' }).click()
    await expect(drawer.getByText(/停用上游 OIDC 身份源会撤销/)).toBeVisible()
    await drawer.getByRole('button', { name: '取消' }).click()
    try {
      const disabled = await change(page, source.id, false)
      await audit(page, source.id, disabled.operation, 'identity_source.disable')
      const enabled = await change(page, source.id, true)
      if (enabled.operation === disabled.operation || enabled.version === disabled.version) {
        throw new Error('身份源变更复用了操作或版本')
      }
      await audit(page, source.id, enabled.operation, 'identity_source.enable')
    } finally {
      await restoreSource(page, source)
    }
  })
})
