import { expect, type Page } from '@playwright/test'

import { failure } from './contract-server'
import { test } from './org-contract-cases'
import { orgLogin } from './org-contract-ui'

const path = '/platform/trust-domains'
const permission = 'platform.private_ca.trust_domains.read'
const certificateRead = 'platform.private_ca.certificates.read'
const domains = Array.from({ length: 22 }, (_, index) => ({
  id: `domain-${index + 1}`,
  name: `domain-${index + 1}.example.test`,
  status: index === 20 ? 'disabled' : index === 21 ? 'retired' : 'active',
}))

async function checkSearchLayout(page: Page) {
  const search = page.getByRole('searchbox', { name: '搜索信任域名' })
  const query = page.getByRole('button', { name: '查询', exact: true })
  const clear = page.getByRole('button', { name: '清除筛选', exact: true })
  await expect(search).toBeVisible()
  await expect(query).toBeVisible()
  await expect(clear).toBeVisible()
  await expect
    .poll(async () => {
      const buttons = await Promise.all([query.boundingBox(), clear.boundingBox()])
      return Math.min(...buttons.map((button) => button?.height ?? 0))
    })
    .toBeGreaterThanOrEqual(44)
  const [inputBox, queryBox, clearBox] = await Promise.all([
    search.boundingBox(),
    query.boundingBox(),
    clear.boundingBox(),
  ])
  expect(inputBox!.width).toBeGreaterThanOrEqual(96)
  expect(queryBox!.x).toBeGreaterThanOrEqual(inputBox!.x + inputBox!.width)
  expect(clearBox!.x).toBeGreaterThanOrEqual(queryBox!.x + queryBox!.width)
  for (const button of [queryBox!, clearBox!]) {
    expect(button.width).toBeGreaterThanOrEqual(44)
    expect(button.height).toBeGreaterThanOrEqual(44)
    expect(
      Math.abs(button.y + button.height / 2 - inputBox!.y - inputBox!.height / 2),
    ).toBeLessThanOrEqual(2)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
}

test('platform trust domains filter and paginate with separately revocable access', async ({
  page,
  orgApi,
}) => {
  orgApi.modules = ['organization-management', 'resources']
  orgApi.platformPermissions = [certificateRead]
  orgApi.override('GET', path, (request) => {
    if (!orgApi.platformPermissions.includes(permission)) {
      return failure(403, 'permission_denied')
    }
    const query = new URL(request.url()).searchParams
    const status = query.get('status')
    const items = domains.filter((domain) => !status || domain.status === status)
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
  const link = page
    .getByRole('navigation', { name: '工作区页面' })
    .getByRole('link', { name: '平台信任域', exact: true })
  const certificates = navigation.getByRole('link', { name: '证书与身份', exact: true })
  await expect(link).toHaveCount(0)
  await expect(certificates).toBeVisible()
  await page.goto('/platform/certificates/trust-domains')
  await expect(page.getByText('当前账号无权访问此页面。请联系组织管理员。')).toBeVisible()
  expect(orgApi.calls.some((call) => call.includes(`/api/v1${path}`))).toBe(false)

  orgApi.platformPermissions.push(permission)
  await page.reload()
  await expect(link).toBeVisible()
  await expect(page.getByRole('heading', { name: '平台信任域', exact: true })).toBeVisible()
  const first = page.getByRole('cell', { name: 'domain-1.example.test', exact: true })
  const disabled = page.getByRole('cell', { name: 'domain-21.example.test', exact: true })
  const retired = page.getByRole('cell', { name: 'domain-22.example.test', exact: true })
  await expect(first).toBeVisible()
  await page.setViewportSize({ width: 390, height: 800 })
  await checkSearchLayout(page)
  await page.setViewportSize({ width: 320, height: 800 })
  await checkSearchLayout(page)
  await page.getByRole('button', { name: '下一页' }).click()
  await expect(disabled).toBeVisible()
  await expect(retired).toBeVisible()
  const filtered = page.waitForResponse((response) => {
    const url = new URL(response.url())
    return url.pathname === `/api/v1${path}` && url.searchParams.get('status') === 'retired'
  })
  await page.getByRole('combobox', { name: '状态', exact: true }).selectOption('retired')
  await page.getByRole('button', { name: '查询', exact: true }).click()
  expect(new URL((await filtered).url()).searchParams.get('page')).toBe('1')
  await expect(retired).toBeVisible()
  await expect(disabled).toHaveCount(0)

  orgApi.platformPermissions = [certificateRead]
  const denied = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === `/api/v1${path}` && response.status() === 403,
  )
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByRole('button', { name: '刷新数据' }).click()
  await denied
  await expect(retired).toHaveCount(0)
  await expect(link).toHaveCount(0)
  await expect(certificates).toBeVisible()
  expect(orgApi.writes).toHaveLength(0)
})
