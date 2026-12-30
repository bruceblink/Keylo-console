import { expect } from '@playwright/test'

import { failure } from './contract-server'
import { test } from './org-contract-cases'
import { orgLogin } from './org-contract-ui'

const permission = 'organization.applications.read'
const statuses = ['active', 'disabled', 'archived'] as const
const applications = Array.from({ length: 24 }, (_, index) => {
  const number = String(index + 1).padStart(2, '0')
  return {
    id: `app-${number}`,
    name: `Browser application ${number}`,
    slug: `browser-app-${number}`,
    kind: 'web',
    status: statuses[index % 3],
  }
})

test('未启用资源模块或缺少应用读取权限时不显示目录', async ({ page, orgApi }) => {
  orgApi.permissions = [permission]
  await orgLogin(page)
  await expect(page.getByRole('link', { name: '组织应用', exact: true })).toHaveCount(0)
  await page.goto('/organization/applications')
  await expect(page.getByText(/资源模块未启用/)).toBeVisible()
  expect(orgApi.reads.some((path) => path.includes('/applications'))).toBe(false)
  orgApi.modules.push('resources')
  orgApi.permissions = []
  await page.reload()
  await expect(page.getByText(/无权访问/)).toBeVisible()
  await expect(page.getByRole('link', { name: '组织应用', exact: true })).toHaveCount(0)
  expect(orgApi.reads.some((path) => path.includes('/applications'))).toBe(false)
})

test('组织应用目录搜索、状态、分页及权限变化', async ({ page, orgApi }) => {
  orgApi.permissions = [permission]
  orgApi.secondPermissions = [permission]
  orgApi.modules.push('resources')
  for (const org of ['org-first', 'org-second']) {
    orgApi.override('GET', `/organizations/${org}/applications`, (request) => {
      const url = new URL(request.url())
      orgApi.reads.push(`${url.pathname}${url.search}`)
      if (!orgApi.signedIn || !orgApi.permissions.includes(permission)) {
        return failure(403, 'permission_denied')
      }
      if (orgApi.selected !== org) {
        return failure(404, 'not_found')
      }
      const q = url.searchParams.get('q')?.toLowerCase() ?? ''
      const status = url.searchParams.get('status')
      const page = Number(url.searchParams.get('page') ?? 1)
      const size = Number(url.searchParams.get('page_size') ?? 20)
      const source =
        org === 'org-first'
          ? applications
          : [{ ...applications[0]!, name: 'Secondary application' }]
      const items = source.filter(
        (item) =>
          (!q || item.name.toLowerCase().includes(q) || item.slug.toLowerCase().includes(q)) &&
          (!status || item.status === status),
      )
      return {
        status: 200,
        json: {
          items: items.slice((page - 1) * size, page * size),
          pagination: {
            page,
            page_size: size,
            total: items.length,
            total_pages: Math.ceil(items.length / size),
          },
        },
      }
    })
  }
  await orgLogin(page)
  await page.goto('/organization/applications')
  await expect(page.getByRole('heading', { name: '组织应用' })).toBeVisible()
  await expect(
    page.getByText('Browser application 01', { exact: true }).filter({ visible: true }),
  ).toBeVisible()
  await page.getByRole('button', { name: '下一页' }).click()
  await expect(
    page.getByText('Browser application 24', { exact: true }).filter({ visible: true }),
  ).toBeVisible()
  await page.getByLabel('搜索应用名称或标识').fill('  BROWSER-APP-02  ')
  await page.getByRole('button', { name: '查询', exact: true }).click()
  await expect(
    page.getByText('Browser application 02', { exact: true }).filter({ visible: true }),
  ).toBeVisible()
  await expect(page.getByText('Browser application 24', { exact: true })).toHaveCount(0)
  await page.getByLabel('应用状态').selectOption('archived')
  await expect(page.getByText('暂无组织应用。', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '清除筛选' }).click()
  await expect(
    page.getByText('Browser application 01', { exact: true }).filter({ visible: true }),
  ).toBeVisible()
  await page.getByRole('link', { name: '个人账户', exact: true }).click()
  await page.getByLabel('当前组织').selectOption('org-second')
  await page.getByRole('button', { name: '切换组织' }).click()
  await page.getByRole('link', { name: '组织应用', exact: true }).click()
  await expect(
    page.getByText('Secondary application', { exact: true }).filter({ visible: true }),
  ).toBeVisible()
  await expect(page.getByText('Browser application 01', { exact: true })).toHaveCount(0)
  expect(orgApi.reads.some((path) => path.includes('q=BROWSER-APP-02'))).toBe(true)
  expect(orgApi.reads.some((path) => path.includes('page=2'))).toBe(true)
})

test('组织应用目录在错误后重试并在撤权后清除数据', async ({ page, orgApi }) => {
  orgApi.permissions = [permission]
  orgApi.modules.push('resources')
  let failureMode: 'unavailable' | 'denied' | undefined = 'unavailable'
  orgApi.override('GET', '/organizations/org-first/applications', () => {
    if (failureMode === 'unavailable') {
      return failure(503, 'unavailable')
    }
    if (failureMode === 'denied') {
      orgApi.permissions = []
      return failure(403, 'permission_denied')
    }
    return {
      status: 200,
      json: {
        items: [applications[0]],
        pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 },
      },
    }
  })
  await orgLogin(page)
  await page.goto('/organization/applications')
  await expect(page.getByRole('button', { name: '重试' })).toBeVisible()
  failureMode = undefined
  await page.getByRole('button', { name: '重试' }).click()
  await expect(
    page.getByText('Browser application 01', { exact: true }).filter({ visible: true }),
  ).toBeVisible()
  failureMode = 'denied'
  await page.getByRole('button', { name: '刷新数据' }).click()
  await expect(page.getByText('Browser application 01', { exact: true })).toHaveCount(0)
  await expect(page.getByText(/权限已变化|无权访问/).first()).toBeVisible()
})
