import { expect, test, type Page } from '@playwright/test'

import { readJson } from './organization-response'
import { businessLogin, businessWrite, withBusinessPage } from './real-business-browser'
import { required, requireStatus, responseFor } from './real-org-browser'

type Domain = { id: string; name: string; status: string }
const path = '/platform/trust-domains'

async function openDomain(page: Page) {
  const id = required('KEYLO_E2E_TRUST_DOMAIN_TARGET')
  await page.goto('/platform/certificates/trust-domains')
  const response = await responseFor(page, 'GET', `${path}/${encodeURIComponent(id)}`, () =>
    page.getByRole('button', { name: `查看信任域详情 ${id}`, exact: true }).press('Enter'),
  )
  requireStatus(response, 200)
  const domain = await readJson<Domain>(response)
  if (domain.id !== id || domain.status !== 'active' || Object.keys(domain).length !== 3) {
    throw new Error('合成信任域不可停用')
  }
  const etag = response.headers().etag
  expect(etag).toMatch(/^"[0-9a-f]{64}"$/)
  const drawer = page.getByRole('dialog', { name: '信任域详情' })
  await expect(drawer.getByText(id, { exact: true })).toBeVisible()
  return { id, etag, drawer }
}

async function audit(page: Page, id: string, operation: string) {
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
        item.action === 'trust_domain.disable' &&
        item.target_type === 'trust_domain' &&
        item.target_id === id &&
        item.operation_id === operation,
    )
  ) {
    throw new Error('信任域停用审计缺失')
  }
  const receipt = await page.request.get(`/api/v1/operations/${operation}`)
  requireStatus(receipt, 200)
  const result = await readJson<{ status: string; resource_id: string }>(receipt)
  if (result.status !== 'completed' || result.resource_id !== id) {
    throw new Error('信任域停用回执不一致')
  }
}

test('real platform trust domain disable requires TOTP and records audit', async ({
  browser,
  baseURL,
}) => {
  test.skip(
    process.env.KEYLO_E2E_PLATFORM_TRUST_DOMAIN_DISABLE !== '1',
    '需要隔离库的信任域停用测试入口',
  )
  test.setTimeout(300_000)
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'platform')
    const { id, etag, drawer } = await openDomain(page)
    await page.setViewportSize({ width: 320, height: 800 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await drawer.getByRole('button', { name: '停用信任域' }).click()
    await expect(drawer.getByText(/停用后无法恢复/)).toBeVisible()
    await drawer.getByRole('button', { name: '取消' }).click()
    await drawer.getByRole('button', { name: '停用信任域' }).click()
    const response = await businessWrite(
      page,
      'PUT',
      `${path}/${encodeURIComponent(id)}/status`,
      200,
      () => drawer.getByRole('button', { name: '确认停用' }).click(),
      true,
    )
    const request = response.request()
    const headers = request.headers()
    const updated = response.headers().etag
    const operation = headers['idempotency-key']
    if (
      headers['if-match'] !== etag ||
      !/^"[0-9a-f]{64}"$/.test(updated) ||
      updated === etag ||
      !operation ||
      !headers['x-step-up-proof'] ||
      request.postDataJSON().status !== 'disabled' ||
      Object.keys(request.postDataJSON()).length !== 1
    ) {
      throw new Error('信任域停用请求或版本无效')
    }
    const domain = await readJson<Domain>(response)
    if (domain.id !== id || domain.status !== 'disabled' || Object.keys(domain).length !== 3) {
      throw new Error('信任域停用响应不一致')
    }
    await expect(drawer.getByText('已停用', { exact: true })).toBeVisible()
    await expect(drawer.getByRole('button', { name: '停用信任域' })).toHaveCount(0)
    await audit(page, id, operation)
  })
})
