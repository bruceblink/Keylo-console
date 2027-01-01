import { expect, test as base } from '@playwright/test'

import { InboxContractServer } from './inbox-contract-server'
import { orgLogin } from './org-contract-ui'

const test = base.extend<{ navigationApi: InboxContractServer }>({
  navigationApi: async ({ page, baseURL }, use) => {
    const api = new InboxContractServer()
    api.modules = ['organization-management', 'resources']
    api.permissions = [
      'organization.dictionaries.read',
      'organization.dictionaries.export',
      'organization.announcements.read',
      'organization.approvals.manage',
      'organization.parameters.read',
      'organization.audit.read',
    ]
    api.platformPermissions = [
      'platform.dictionaries.read',
      'platform.parameters.read',
      'platform.announcements.read',
      'platform.audit.read',
      'platform.private_ca.certificates.read',
      'platform.private_ca.trust_domains.read',
      'platform.private_ca.profiles.read',
      'platform.workload_identities.read',
    ]
    const lists = [
      '/organizations/org-first/dictionaries',
      '/organizations/org-first/jobs',
      '/organizations/org-first/approvals',
      '/organizations/org-first/parameters',
      '/organizations/org-first/announcements',
      '/organizations/org-first/published-announcements',
      '/platform/dictionaries',
      '/platform/parameters',
      '/platform/announcements',
      '/platform/audit-events',
      '/platform/certificates',
      '/platform/trust-domains',
      '/platform/certificate-profiles',
      '/platform/workload-identities',
    ]
    for (const path of lists) {
      api.override('GET', path, () => ({
        status: 200,
        json: { items: [], pagination: { page: 1, page_size: 20, total: 0, total_pages: 0 } },
      }))
    }
    api.override(
      'GET',
      '/organizations/org-first/approval-workflows/announcement-publication',
      () => ({
        status: 200,
        headers: { ETag: `"${'a'.repeat(64)}"` },
        json: { revision: 0 },
      }),
    )
    await api.attach(page, baseURL)
    await use(api)
    expect(api.unexpected).toEqual([])
  },
})

const groups = [
  { name: '消息中心', first: '/inbox', children: ['/inbox/announcements'] },
  {
    name: '字典管理',
    first: '/dictionaries',
    children: ['/dictionaries/jobs', '/dictionaries/platform'],
  },
  {
    name: '审批',
    first: '/organization/approvals',
    children: ['/organization/approvals/workflow'],
  },
  { name: '参数管理', first: '/parameters', children: ['/parameters/platform'] },
  {
    name: '公告管理',
    first: '/announcement-management',
    children: ['/announcement-management/platform'],
  },
  { name: '审计日志', first: '/audit', children: ['/audit/platform'] },
  {
    name: '证书与身份',
    first: '/platform/certificates',
    children: [
      '/platform/certificates/trust-domains',
      '/platform/certificates/profiles',
      '/platform/certificates/workload-identities',
    ],
  },
]

for (const group of groups) {
  for (const child of group.children) {
    test(`${group.name} 可以切换到 ${child} 并前进后退`, async ({ page, navigationApi }) => {
      await orgLogin(page)
      const sidebar = page.getByRole('navigation', { name: '管理导航' })
      const workspace = page.getByRole('navigation', { name: '工作区页面' })
      await sidebar.getByRole('link', { name: group.name, exact: true }).click()
      await expect(page).toHaveURL(group.first)
      await expect(workspace.locator(`a[href="${group.first}"]`)).toHaveAttribute(
        'aria-current',
        'page',
      )
      await workspace.locator(`a[href="${child}"]`).click()
      await expect(page).toHaveURL(child)
      await expect(workspace.locator(`a[href="${child}"]`)).toHaveAttribute('aria-current', 'page')
      await page.goBack()
      await expect(page).toHaveURL(group.first)
      await page.goForward()
      await expect(page).toHaveURL(child)
      await workspace.locator(`a[href="${group.first}"]`).click()
      await expect(page).toHaveURL(group.first)
      expect(navigationApi.writes).toEqual([])
    })
  }
}
test('仅有子页权限时入口直达，撤销后隐藏无权限链接', async ({ page, navigationApi }) => {
  navigationApi.permissions = ['organization.dictionaries.import']
  navigationApi.platformPermissions = ['platform.private_ca.profiles.read']
  await orgLogin(page)
  const sidebar = page.getByRole('navigation', { name: '管理导航' })
  const dictionaries = sidebar.getByRole('link', { name: '字典管理', exact: true })
  const certificates = sidebar.getByRole('link', { name: '证书与身份', exact: true })
  await expect(dictionaries).toHaveAttribute('href', '/dictionaries/jobs')
  await expect(certificates).toHaveAttribute('href', '/platform/certificates/profiles')
  await certificates.click()
  await expect(page).toHaveURL('/platform/certificates/profiles')
  await expect(page.getByRole('heading', { name: '平台证书签发策略' })).toBeVisible()
  await expect(page.locator('a[href="/platform/certificates"]')).toHaveCount(0)
  await page.goto('/platform/certificates')
  await expect(page.getByText('当前账号无权访问此页面。请联系组织管理员。')).toBeVisible()
  await page.goto('/organization/approval-workflow')
  await expect(page.getByRole('heading', { name: '页面不存在' })).toBeVisible()
})

test('组织与平台切换清除表单并使用各自范围', async ({ page, navigationApi }) => {
  await orgLogin(page)
  await page
    .getByRole('navigation', { name: '管理导航' })
    .getByRole('link', { name: '字典管理' })
    .click()
  const search = page.getByRole('searchbox', { name: '搜索字典', exact: true })
  await search.fill('组织草稿')
  const workspace = page.getByRole('navigation', { name: '工作区页面' })
  await workspace.getByRole('link', { name: '平台 · 字典管理' }).click()
  await expect(page).toHaveURL('/dictionaries/platform')
  await expect(search).toHaveValue('')
  expect(navigationApi.calls.some((call) => call.includes('/api/v1/platform/dictionaries'))).toBe(
    true,
  )
  await workspace.getByRole('link', { name: '当前组织 · 字典管理' }).click()
  await expect(search).toHaveValue('')
  expect(navigationApi.writes).toEqual([])
})
