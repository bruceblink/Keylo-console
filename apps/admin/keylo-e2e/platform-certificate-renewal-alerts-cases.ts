import { expect } from '@playwright/test'

import { failure } from './contract-server'
import { test } from './org-contract-cases'
import { orgLogin } from './org-contract-ui'

const path = '/platform/certificates'
const endpoint = '/platform/certificate-renewal-alerts'
const permission = 'platform.private_ca.certificates.read'
const alerts = Array.from({ length: 25 }, (_, index) => ({
  certificate_id: `cert-${index}`,
  subject: `Renewal alert ${String(index).padStart(2, '0')}`,
  trust_domain: 'example.test',
  not_after: '2026-12-30T00:00:00Z',
  severity: index === 0 ? 'expired' : 'expiring',
  renewal_status: index === 0 ? 'failed' : 'queued',
  recovery_status: index === 0 ? 'succeeded' : null,
}))

test('renewal alerts are read only, scoped and usable on narrow screens', async ({
  page,
  orgApi,
}) => {
  orgApi.modules = ['organization-management', 'resources']
  orgApi.platformPermissions = [permission]
  orgApi.override('GET', '/platform/certificates', () => ({
    status: 200,
    json: { items: [], pagination: { page: 1, page_size: 20, total: 0, total_pages: 0 } },
  }))
  orgApi.override('GET', endpoint, (request) => {
    if (!orgApi.platformPermissions.includes(permission)) {
      return failure(403, 'permission_denied')
    }
    const query = new URL(request.url()).searchParams
    const current = Number(query.get('page'))
    const size = Number(query.get('page_size'))
    const severity = query.get('severity')
    const items = alerts.filter(
      (item) =>
        (!severity || item.severity === severity) &&
        (query.get('within_days') !== '7' || item.certificate_id !== 'cert-24'),
    )
    return {
      status: 200,
      json: {
        items: items.slice((current - 1) * size, current * size),
        pagination: {
          page: current,
          page_size: size,
          total: items.length,
          total_pages: Math.ceil(items.length / size),
        },
      },
    }
  })
  await orgLogin(page)
  await page.goto(path)
  await expect(page.getByRole('radio', { name: '证书', exact: true })).toBeChecked()
  const alertSwitch = page.getByRole('radio', { name: '续期告警', exact: true })
  const certificateSwitch = page.getByRole('radio', { name: '证书', exact: true })
  const certificateLabel = await certificateSwitch.locator('..').boundingBox()
  const alertLabel = await alertSwitch.locator('..').boundingBox()
  expect(certificateLabel).not.toBeNull()
  expect(alertLabel).not.toBeNull()
  expect(certificateLabel!.height).toBe(alertLabel!.height)
  expect(certificateLabel!.y).toBe(alertLabel!.y)
  await expect(certificateSwitch.locator('..')).toHaveCSS('border-top-style', 'solid')
  await expect(alertSwitch.locator('..')).toHaveCSS('border-top-style', 'solid')
  await alertSwitch.focus()
  await page.keyboard.press('Space')
  await expect(alertSwitch).toBeChecked()
  await certificateSwitch.check()
  await expect(certificateSwitch).toBeChecked()
  await alertSwitch.check()
  await expect(page.getByText('Renewal alert 00')).toBeVisible()
  await expect(page.getByText('失败', { exact: true })).toBeVisible()
  await expect(page.getByText('成功', { exact: true })).toBeVisible()
  await page.setViewportSize({ width: 320, height: 800 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await Promise.all(
    ['到期窗口', '告警级别'].map(async (name) => {
      const select = page.getByRole('combobox', { name })
      await expect(select).toBeVisible()
      expect(await select.evaluate((element) => element.parentElement?.tagName)).toBe('LABEL')
    }),
  )
  await page.getByRole('button', { name: '下一页' }).click()
  await expect(page.getByText('Renewal alert 20')).toBeVisible()
  const filtered = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === `/api/v1${endpoint}` &&
      new URL(response.url()).searchParams.get('severity') === 'expired',
  )
  await page.getByRole('combobox', { name: '告警级别' }).selectOption('expired')
  expect(new URL((await filtered).url()).searchParams.get('page')).toBe('1')
  await expect(page.getByText('Renewal alert 00')).toBeVisible()
  await page.getByRole('combobox', { name: '到期窗口' }).selectOption('7')
  await expect(page.getByText('Renewal alert 00')).toBeVisible()
  orgApi.platformPermissions = ['platform.accounts.read']
  const denied = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === `/api/v1${endpoint}` && response.status() === 403,
  )
  await page.getByRole('button', { name: '刷新数据' }).click()
  await denied
  await expect(page.getByText('Renewal alert 00')).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(0)
})
