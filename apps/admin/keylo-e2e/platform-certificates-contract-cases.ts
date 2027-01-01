import { expect } from '@playwright/test'

import { failure } from './contract-server'
import { test } from './org-contract-cases'
import { orgLogin } from './org-contract-ui'

const path = '/platform/certificates'
const permission = 'platform.private_ca.certificates.read'
const certificates = Array.from({ length: 21 }, (_, index) => ({
  id: `certificate-${index + 1}`,
  serial_number: `serial-${index + 1}`,
  subject: `node-${index + 1}.example.test`,
  trust_domain: 'example.test',
  status: index === 20 ? 'revoked' : 'issued',
  not_before: '2026-01-01T00:00:00Z',
  not_after: '2027-01-01T00:00:00Z',
}))

test('platform certificates are scoped, paginated and cleared after revocation', async ({
  page,
  orgApi,
}) => {
  orgApi.modules = ['organization-management', 'resources']
  orgApi.platformPermissions = ['platform.accounts.read']
  orgApi.override('GET', path, (request) => {
    if (!orgApi.platformPermissions.includes(permission)) {
      return failure(403, 'permission_denied')
    }
    const query = new URL(request.url()).searchParams
    const status = query.get('status')
    const items = certificates.filter((certificate) => !status || certificate.status === status)
    const current = Number(query.get('page'))
    const size = Number(query.get('page_size'))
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
  const navigation = page.getByRole('navigation', { name: '管理导航' })
  const link = navigation.getByRole('link', { name: '证书与身份', exact: true })
  await expect(link).toHaveCount(0)
  await page.goto(path)
  await expect(page.getByText('当前账号无权访问此页面。请联系组织管理员。')).toBeVisible()
  expect(orgApi.calls.some((call) => call.includes(`/api/v1${path}`))).toBe(false)

  orgApi.platformPermissions.push(permission)
  await page.reload()
  await expect(page.getByRole('heading', { name: '平台证书', exact: true })).toBeVisible()
  const first = page.getByRole('cell', { name: 'serial-1', exact: true })
  const last = page.getByRole('cell', { name: 'serial-21', exact: true })
  await expect(first).toBeVisible()
  await page.setViewportSize({ width: 320, height: 800 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByRole('button', { name: '下一页' }).click()
  await expect(last).toBeVisible()
  const filtered = page.waitForResponse((response) => {
    const url = new URL(response.url())
    return url.pathname === `/api/v1${path}` && url.searchParams.get('status') === 'revoked'
  })
  await page.getByRole('combobox', { name: '状态', exact: true }).selectOption('revoked')
  expect(new URL((await filtered).url()).searchParams.get('page')).toBe('1')
  await expect(last).toBeVisible()
  await expect(first).toHaveCount(0)

  orgApi.platformPermissions = ['platform.accounts.read']
  const denied = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === `/api/v1${path}` && response.status() === 403,
  )
  await page.getByRole('button', { name: '刷新数据' }).click()
  await denied
  await expect(last).toHaveCount(0)
  await expect(link).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(0)
})
