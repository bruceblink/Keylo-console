import { expect, test, type Page } from '@playwright/test'

import { readJson } from './organization-response'
import { businessLogin, businessStep, withBusinessPage } from './real-business-browser'
import { required, requireStatus, responseFor } from './real-org-browser'

const path = '/platform/identity-sources'

async function getList(page: Page, action: () => Promise<void>) {
  const response = await responseFor(page, 'GET', path, action)
  requireStatus(response, 200)
  const data = await readJson<{
    items: {
      id: string
      name: string
      display_name: string
      source_type: string
      active: boolean
    }[]
    pagination: { total: number }
  }>(response)
  for (const source of data.items) {
    expect(Object.keys(source).sort()).toEqual([
      'active',
      'display_name',
      'id',
      'name',
      'source_type',
    ])
  }
  return data
}

test('real platform identity sources list and filter', async ({ browser, baseURL }) => {
  test.skip(!process.env.KEYLO_E2E_IDENTITY_SOURCE_QUERY, '需要隔离库的平台身份源数据')
  const active = required('KEYLO_E2E_IDENTITY_SOURCE_ACTIVE')
  const disabled = required('KEYLO_E2E_IDENTITY_SOURCE_DISABLED')

  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'platform')
    await businessStep(page, '核对平台身份源目录与组合筛选', async () => {
      await getList(page, () =>
        page
          .getByRole('navigation', { name: '管理导航' })
          .getByRole('link', { name: '平台身份源' })
          .click(),
      )
      await expect(page.getByRole('heading', { name: '平台身份源', exact: true })).toBeVisible()
      const search = page.getByRole('textbox', { name: '按名称或显示名称搜索' })
      await search.fill(required('KEYLO_E2E_IDENTITY_SOURCE_QUERY'))
      const filtered = await getList(page, () => search.press('Enter'))
      expect(filtered.pagination.total).toBe(2)
      expect(filtered.items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ name: active, source_type: 'oauth2', active: true }),
          expect.objectContaining({ name: disabled, source_type: 'oidc_upstream', active: false }),
        ]),
      )
      const activeCell = page.getByRole('cell', { name: active, exact: true })
      const disabledCell = page.getByRole('cell', { name: disabled, exact: true })
      await expect(activeCell).toBeVisible()
      await expect(disabledCell).toBeVisible()
      const status = page.getByRole('combobox', { name: '状态', exact: true })
      const activeResult = await getList(page, () =>
        status.selectOption('active').then(() => undefined),
      )
      expect(activeResult.pagination.total).toBe(1)
      await expect(activeCell).toBeVisible()
      await expect(disabledCell).toHaveCount(0)
      const disabledResult = await getList(page, () =>
        status.selectOption('disabled').then(() => undefined),
      )
      expect(disabledResult.pagination.total).toBe(1)
      await expect(activeCell).toHaveCount(0)
      await expect(disabledCell).toBeVisible()
    })
  })

  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'admin')
    await businessStep(page, '核对组织管理员无法读取平台身份源', async () => {
      await page.goto(path)
      await expect(page.getByText('当前账号无权访问此页面。请联系组织管理员。')).toBeVisible()
      requireStatus(await page.request.get(`/api/v1${path}`), 403)
    })
  })
})
