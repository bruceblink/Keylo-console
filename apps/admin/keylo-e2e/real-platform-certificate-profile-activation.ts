import { expect, test, type Page } from '@playwright/test'

import { readJson } from './organization-response'
import { businessLogin, businessWrite, withBusinessPage } from './real-business-browser'
import { required, requireStatus, responseFor } from './real-org-browser'

type Profile = { id: string; status: string; version: string; activation_available: boolean }
const path = '/platform/certificate-profiles'

async function openProfile(page: Page) {
  const id = required('KEYLO_E2E_CERTIFICATE_PROFILE_TARGET')
  await page.goto('/platform/certificates/profiles')
  const response = await responseFor(page, 'GET', `${path}/${encodeURIComponent(id)}`, () =>
    page.getByRole('button', { name: `查看证书签发策略详情 ${id}`, exact: true }).press('Enter'),
  )
  requireStatus(response, 200)
  const profile = await readJson<Profile>(response)
  if (
    profile.id !== id ||
    profile.status !== 'draft' ||
    !profile.activation_available ||
    typeof profile.version !== 'string' ||
    Object.keys(profile).length !== 8
  ) {
    throw new Error('合成证书签发策略不可激活')
  }
  const etag = response.headers().etag
  expect(etag).toMatch(/^"[0-9a-f]{64}"$/)
  const drawer = page.getByRole('dialog', { name: '证书签发策略详情' })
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
        item.action === 'certificate_profile.activate' &&
        item.target_type === 'certificate_profile' &&
        item.target_id === id &&
        item.operation_id === operation,
    )
  ) {
    throw new Error('证书签发策略激活审计缺失')
  }
  const receipt = await page.request.get(`/api/v1/operations/${operation}`)
  requireStatus(receipt, 200)
  const result = await readJson<{ status: string; resource_id: string }>(receipt)
  if (result.status !== 'completed' || result.resource_id !== id) {
    throw new Error('证书签发策略激活回执不一致')
  }
}

test('real platform certificate profile activation requires TOTP and records audit', async ({
  browser,
  baseURL,
}) => {
  test.skip(
    process.env.KEYLO_E2E_PLATFORM_CERTIFICATE_PROFILE_ACTIVATION !== '1',
    '需要隔离库的策略激活测试入口',
  )
  test.setTimeout(300_000)
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'platform')
    const { id, etag, drawer } = await openProfile(page)
    await page.setViewportSize({ width: 320, height: 800 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await drawer.getByRole('button', { name: '激活策略' }).click()
    await expect(drawer.getByText(/激活后无法恢复为草稿/)).toBeVisible()
    await drawer.getByRole('button', { name: '取消' }).click()
    await drawer.getByRole('button', { name: '激活策略' }).click()
    const response = await businessWrite(
      page,
      'PUT',
      `${path}/${encodeURIComponent(id)}/status`,
      200,
      () => drawer.getByRole('button', { name: '确认激活' }).click(),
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
      request.postDataJSON().status !== 'active' ||
      Object.keys(request.postDataJSON()).length !== 1
    ) {
      throw new Error('证书签发策略激活请求或版本无效')
    }
    const profile = await readJson<Profile>(response)
    if (
      profile.id !== id ||
      profile.status !== 'active' ||
      profile.activation_available ||
      Object.keys(profile).length !== 8
    ) {
      throw new Error('证书签发策略激活响应不一致')
    }
    await expect(drawer.getByText('已启用', { exact: true })).toBeVisible()
    await expect(drawer.getByRole('button', { name: '激活策略' })).toHaveCount(0)
    await audit(page, id, operation)
  })
})
