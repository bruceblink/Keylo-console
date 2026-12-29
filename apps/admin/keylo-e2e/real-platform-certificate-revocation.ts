import { expect, test, type Page } from '@playwright/test'

import { readJson } from './organization-response'
import { businessLogin, businessWrite, withBusinessPage } from './real-business-browser'
import { required, requireStatus, responseFor } from './real-org-browser'

type Certificate = { id: string; status: string; serial_number: string }
const path = '/platform/certificates'
const reason = '合成验收撤销原因'

async function openCertificate(page: Page) {
  const id = required('KEYLO_E2E_CERTIFICATE_TARGET')
  await page.goto(path)
  const drawer = page.getByRole('dialog', { name: '证书详情' })
  const response = await responseFor(page, 'GET', `${path}/${encodeURIComponent(id)}`, () =>
    page.getByRole('button', { name: `查看证书详情 ${id}`, exact: true }).press('Enter'),
  )
  requireStatus(response, 200)
  const certificate = await readJson<Certificate>(response)
  if (certificate.id !== id || certificate.status !== 'issued') {
    throw new Error('合成证书不可撤销')
  }
  expect(response.headers().etag).toMatch(/^"[0-9a-f]{64}"$/)
  await expect(drawer.getByText(id, { exact: true })).toBeVisible()
  return { id, drawer, etag: response.headers().etag }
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
        item.action === 'certificate.revoke' &&
        item.target_type === 'certificate' &&
        item.target_id === id &&
        item.operation_id === operation,
    )
  ) {
    throw new Error('证书撤销审计缺失')
  }
  const receipt = await page.request.get(`/api/v1/operations/${operation}`)
  requireStatus(receipt, 200)
  const result = await readJson<{ status: string; resource_id: string }>(receipt)
  if (result.status !== 'completed' || result.resource_id !== id) {
    throw new Error('证书撤销回执不一致')
  }
}

test('real platform certificate revocation requires TOTP and records audit', async ({
  browser,
  baseURL,
}) => {
  test.skip(
    process.env.KEYLO_E2E_PLATFORM_CERTIFICATE_REVOCATION !== '1',
    '需要隔离库的证书撤销测试入口',
  )
  test.setTimeout(300_000)
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'platform')
    const { id, drawer, etag } = await openCertificate(page)
    await page.setViewportSize({ width: 320, height: 800 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await drawer.getByRole('button', { name: '撤销证书' }).click()
    await expect(drawer.getByText(/撤销不可恢复/)).toBeVisible()
    await drawer.getByRole('button', { name: '取消' }).click()
    await drawer.getByRole('button', { name: '撤销证书' }).click()
    await drawer.getByLabel('撤销原因').fill(reason)
    const response = await businessWrite(
      page,
      'PUT',
      `${path}/${encodeURIComponent(id)}/revocation`,
      200,
      () => drawer.getByRole('button', { name: '确认撤销' }).click(),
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
      request.postDataJSON().reason !== reason ||
      Object.keys(request.postDataJSON()).length !== 1
    ) {
      throw new Error('证书撤销请求或版本无效')
    }
    const certificate = await readJson<Certificate>(response)
    if (
      certificate.id !== id ||
      certificate.status !== 'revoked' ||
      Object.keys(certificate).length !== 7
    ) {
      throw new Error('证书撤销响应不一致')
    }
    await expect(drawer.getByText('已撤销', { exact: true })).toBeVisible()
    await expect(drawer.getByRole('button', { name: '撤销证书' })).toHaveCount(0)
    await audit(page, id, operation)
  })
})
