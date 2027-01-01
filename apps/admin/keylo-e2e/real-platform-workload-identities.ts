import { expect, test } from '@playwright/test'

import { readJson } from './organization-response'
import { businessLogin, businessStep, withBusinessPage } from './real-business-browser'
import { required, requireStatus, responseFor } from './real-org-browser'

const path = '/platform/workload-identities'

type BindingPage = {
  items: { id: string; principal_id: string; status: string }[]
  pagination: { page: number; total: number; total_pages: number }
}

test('real platform workload identity bindings and permissions', async ({ browser, baseURL }) => {
  test.skip(
    !process.env.KEYLO_E2E_WORKLOAD_IDENTITY_PRINCIPAL_ID,
    '需要隔离库的合成工作负载身份绑定',
  )
  const principal = required('KEYLO_E2E_WORKLOAD_IDENTITY_PRINCIPAL_ID')
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'platform')
    await businessStep(page, '核对平台绑定分页和已撤销记录', async () => {
      const first = await responseFor(page, 'GET', path, async () => {
        await page.goto('/platform/certificates/workload-identities')
      })
      requireStatus(first, 200)
      const initial = await readJson<BindingPage>(first)
      expect(initial.pagination).toMatchObject({ page: 1, total: 22, total_pages: 2 })
      await expect(
        page.getByRole('heading', { name: '平台工作负载身份', exact: true }),
      ).toBeVisible()
      const second = await responseFor(page, 'GET', path, () =>
        page.getByRole('button', { name: '下一页' }).click(),
      )
      requireStatus(second, 200)
      expect((await readJson<BindingPage>(second)).pagination.page).toBe(2)
      const filtered = await responseFor(page, 'GET', path, async () => {
        await page.getByRole('combobox', { name: '状态', exact: true }).selectOption('revoked')
      })
      requireStatus(filtered, 200)
      const payload = await readJson<BindingPage>(filtered)
      expect(new URL(filtered.url()).searchParams.get('page')).toBe('1')
      expect(payload.pagination).toMatchObject({ page: 1, total: 1 })
      expect(payload.items).toMatchObject([{ principal_id: principal, status: 'revoked' }])
      expect(Object.keys(payload.items[0]!).sort()).toEqual([
        'id',
        'not_after',
        'not_before',
        'principal_id',
        'principal_type',
        'status',
        'trust_domain',
        'workload_path',
      ])
      await expect(page.getByRole('cell', { name: principal, exact: true })).toBeVisible()
    })
  })
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'admin')
    await businessStep(page, '核对仅组织权限无法读取平台工作负载身份', async () => {
      await page.goto('/platform/certificates/workload-identities')
      await expect(page.getByText('当前账号无权访问此页面。请联系组织管理员。')).toBeVisible()
      requireStatus(await page.request.get(`/api/v1${path}`), 403)
    })
  })
})
