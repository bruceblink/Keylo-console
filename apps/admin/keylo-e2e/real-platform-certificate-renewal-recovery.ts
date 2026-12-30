import { expect, test, type Page } from '@playwright/test'

import { readJson } from './organization-response'
import { businessLogin, businessWrite, withBusinessPage } from './real-business-browser'
import { operationId, requireStatus, responseFor } from './real-org-browser'

const path = '/platform/certificates'
const ready = 'renewal-recovery-ready'
const endpoint = (id: string) => `${path}/${id}/renewal-recovery`

async function openReady(page: Page) {
  await page.goto(path)
  await page.getByRole('radio', { name: '续期告警', exact: true }).click()
  const entry = page.getByRole('button', { name: `恢复证书 ${ready} 的续期` })
  await entry.waitFor()
  const response = await responseFor(page, 'GET', endpoint(ready), () => entry.press('Enter'))
  requireStatus(response, 200)
  expect(await readJson(response)).toEqual({ certificate_id: ready })
  const etag = response.headers().etag
  expect(etag).toMatch(/^"[0-9a-f]{64}"$/)
  const drawer = page.getByRole('dialog', { name: '恢复续期' })
  await expect(drawer.getByText(/查询原签发请求/)).toBeVisible()
  return { drawer, etag }
}

async function checkAudit(page: Page, operation: string) {
  const events = await page.request.get('/api/v1/platform/audit-events', {
    params: { operation_id: operation },
  })
  requireStatus(events, 200)
  const { items } = await readJson<{
    items: { action: string; target_type: string; target_id: string; operation_id: string }[]
  }>(events)
  expect(items).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        action: 'certificate.renewal_recover',
        target_type: 'certificate',
        target_id: ready,
        operation_id: operation,
      }),
    ]),
  )
  const receipt = await page.request.get(`/api/v1/operations/${operation}`)
  requireStatus(receipt, 200)
  expect(await readJson(receipt)).toMatchObject({ status: 'completed', resource_id: ready })
}

test('real platform certificate renewal recovery verifies and records audit', async ({
  browser,
  baseURL,
}) => {
  test.skip(
    process.env.KEYLO_E2E_PLATFORM_CERTIFICATE_RENEWAL_RECOVERY !== '1',
    '需要隔离库的证书续期恢复测试数据',
  )
  test.setTimeout(300_000)
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'platform')
    await Promise.all(
      ['renewal-recovery-active', 'renewal-recovery-no-claim'].map(async (id) =>
        requireStatus(await page.request.get(`/api/v1${endpoint(id)}`), 409),
      ),
    )
    requireStatus(await page.request.get(`/api/v1${endpoint('renewal-recovery-org')}`), 404)
    const { drawer, etag } = await openReady(page)
    await page.setViewportSize({ width: 320, height: 800 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await drawer.getByRole('button', { name: '恢复续期' }).press('Enter')
    await drawer.getByRole('button', { name: '取消' }).click()
    await drawer.getByRole('button', { name: '恢复续期' }).click()
    const response = await businessWrite(
      page,
      'POST',
      endpoint(ready),
      202,
      () => drawer.getByRole('button', { name: '确认恢复' }).click(),
      true,
    )
    const headers = response.request().headers()
    expect(headers['if-match']).toBe(etag)
    expect(Boolean(headers['x-step-up-proof'])).toBe(true)
    expect(response.request().postDataJSON()).toEqual({})
    expect(await readJson(response)).toEqual({ certificate_id: ready, status: 'queued' })
    await expect(drawer).toHaveCount(0)
    await checkAudit(page, operationId(response))
    requireStatus(await page.request.get(`/api/v1${endpoint(ready)}`), 409)
  })
})
