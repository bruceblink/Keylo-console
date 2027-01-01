import { expect, test } from '@playwright/test'

import { readJson } from './organization-response'
import { businessLogin, businessStep, withBusinessPage } from './real-business-browser'
import { required, requireStatus, responseFor } from './real-org-browser'

const path = '/platform/certificate-profiles'

test('real platform certificate profile status and permissions', async ({ browser, baseURL }) => {
  test.skip(!process.env.KEYLO_E2E_CERTIFICATE_PROFILE_NAME, '需要隔离库的合成证书配置')
  const name = required('KEYLO_E2E_CERTIFICATE_PROFILE_NAME')
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'platform')
    await businessStep(page, '核对撤销平台证书签发策略和组织隔离', async () => {
      await page
        .getByRole('navigation', { name: '管理导航' })
        .getByRole('link', { name: '证书与身份', exact: true })
        .click()
      await page
        .getByRole('navigation', { name: '工作区页面' })
        .getByRole('link', { name: '平台证书签发策略', exact: true })
        .click()
      const cell = page.getByRole('cell', { name, exact: true })
      await expect(cell).toBeVisible()
      const status = page.getByRole('combobox', { name: '状态', exact: true })
      const filtered = await responseFor(page, 'GET', path, async () => {
        await status.selectOption('revoked')
        await page.getByRole('button', { name: '查询', exact: true }).click()
      })
      requireStatus(filtered, 200)
      const payload = await readJson<{
        items: { name: string; status: string; version: string }[]
        pagination: { total: number }
      }>(filtered)
      expect(payload.pagination.total).toBe(1)
      expect(payload.items.map((item) => item.name)).toEqual([name])
      expect(payload.items[0]?.status).toBe('revoked')
      expect(payload.items[0]?.version).toBe('9007199254740993')
      expect(Object.keys(payload.items[0]!).sort()).toEqual([
        'id',
        'name',
        'profile_type',
        'status',
        'trust_domain',
        'trust_domain_id',
        'version',
      ])
      await expect(cell).toBeVisible()
    })
  })
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'admin')
    await businessStep(page, '核对仅组织权限无法读取平台证书签发策略', async () => {
      await page.goto('/platform/certificates/profiles')
      await expect(page.getByText('当前账号无权访问此页面。请联系组织管理员。')).toBeVisible()
      requireStatus(await page.request.get(`/api/v1${path}`), 403)
    })
  })
})
