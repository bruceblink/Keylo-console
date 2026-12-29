import { expect, test } from '@playwright/test'

import { readJson } from './organization-response'
import { businessLogin, businessStep, withBusinessPage } from './real-business-browser'
import { required, requireStatus, responseFor } from './real-org-browser'

const path = '/platform/certificates'

test('real platform certificate metadata and permissions', async ({ browser, baseURL }) => {
  test.skip(!process.env.KEYLO_E2E_CERTIFICATE_SERIAL, '需要隔离库的合成证书元数据')
  const serial = required('KEYLO_E2E_CERTIFICATE_SERIAL')
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'platform')
    await businessStep(page, '核对证书状态和公开字段', async () => {
      await page.goto(path)
      const cell = page.getByRole('cell', { name: serial, exact: true })
      await expect(cell).toBeVisible()
      const status = page.getByRole('combobox', { name: '状态', exact: true })
      const filtered = await responseFor(page, 'GET', path, async () => {
        await status.selectOption('revoked')
      })
      requireStatus(filtered, 200)
      const payload = await readJson<{ items: { serial_number: string }[] }>(filtered)
      expect(payload.items.map((item) => item.serial_number)).toEqual([serial])
      expect(Object.keys(payload.items[0]!).sort()).toEqual([
        'id',
        'not_after',
        'not_before',
        'serial_number',
        'status',
        'subject',
        'trust_domain',
      ])
      await expect(cell).toBeVisible()
    })
  })
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'admin')
    await businessStep(page, '核对组织管理员访问被拒绝', async () => {
      await page.goto(path)
      await expect(page.getByText('当前账号无权访问此页面。请联系组织管理员。')).toBeVisible()
      requireStatus(await page.request.get(`/api/v1${path}`), 403)
    })
  })
})
