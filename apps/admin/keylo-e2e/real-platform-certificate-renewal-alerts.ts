import { expect, test } from '@playwright/test'

import { readJson } from './organization-response'
import { businessLogin, businessStep, withBusinessPage } from './real-business-browser'
import { requireStatus, responseFor } from './real-org-browser'

const path = '/platform/certificates'
const endpoint = '/platform/certificate-renewal-alerts'
type AlertPage = {
  items: {
    subject: string
    severity: string
    renewal_status: string | null
    recovery_status: string | null
  }[]
  pagination: { page: number; total: number }
}

test('real platform certificate renewal alerts', async ({ browser, baseURL }) => {
  test.skip(process.env.KEYLO_E2E_RENEWAL_ALERTS !== '1', '需要隔离库的续期告警合成数据')
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'platform')
    await businessStep(page, '核对续期告警、分页、筛选和窄屏', async () => {
      await page.goto(path)
      await expect(page.getByRole('radio', { name: '证书', exact: true })).toBeChecked()
      const first = await responseFor(page, 'GET', endpoint, async () => {
        const control = page.getByRole('radio', { name: '续期告警', exact: true })
        await control.focus()
        await page.keyboard.press('Space')
      })
      requireStatus(first, 200)
      const initial = await readJson<AlertPage>(first)
      expect(initial.pagination).toMatchObject({ page: 1, total: 25 })
      expect(initial.items[0]).toMatchObject({
        subject: 'Renewal alert 00',
        severity: 'expired',
        renewal_status: 'failed',
        recovery_status: 'succeeded',
      })
      await expect(page.getByText('Renewal alert 00', { exact: true })).toBeVisible()
      const row = page.getByRole('row').filter({ hasText: 'Renewal alert 00' })
      await expect(row.getByText('失败', { exact: true })).toBeVisible()
      await expect(row.getByText('成功', { exact: true })).toBeVisible()
      await page.setViewportSize({ width: 320, height: 800 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      )
      const second = await responseFor(page, 'GET', endpoint, () =>
        page.getByRole('button', { name: '下一页' }).click(),
      )
      requireStatus(second, 200)
      expect((await readJson<AlertPage>(second)).pagination.page).toBe(2)
      await expect(page.getByText('Renewal alert 20', { exact: true })).toBeVisible()
      const filtered = await responseFor(page, 'GET', endpoint, () =>
        page
          .getByRole('combobox', { name: '到期窗口' })
          .selectOption('7')
          .then(() => undefined),
      )
      requireStatus(filtered, 200)
      expect((await readJson<AlertPage>(filtered)).pagination).toMatchObject({ page: 1, total: 8 })
      const expired = await responseFor(page, 'GET', endpoint, () =>
        page
          .getByRole('combobox', { name: '告警级别' })
          .selectOption('expired')
          .then(() => undefined),
      )
      requireStatus(expired, 200)
      expect((await readJson<AlertPage>(expired)).items.map((item) => item.subject)).toEqual([
        'Renewal alert 00',
      ])
      await expect(page.getByText('Renewal alert 00', { exact: true })).toBeVisible()
    })
  })
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'admin')
    await businessStep(page, '核对组织管理员不能读取平台告警', async () => {
      await page.goto(path)
      await expect(page.getByText('当前账号无权访问此页面。请联系组织管理员。')).toBeVisible()
      requireStatus(await page.request.get(`/api/v1${endpoint}`), 403)
    })
  })
})
