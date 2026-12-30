import { randomUUID } from 'node:crypto'

import { expect, test, type Page, type Response } from '@playwright/test'

import { readJson } from './organization-response'
import {
  businessLogin,
  businessWrite,
  selectBusinessOrganization,
  withBusinessPage,
} from './real-business-browser'
import { required, requireStatus } from './real-org-browser'

type Session = { active_organization_id: string }
type Application = {
  id: string
  name: string
  slug: string
  status: string
  contact_email: string | null
}

async function verifyAudit(
  page: Page,
  org: string,
  response: Response,
  action: string,
  id: string,
) {
  const operation = response.request().headers()['idempotency-key']
  expect(operation).toBeTruthy()
  const receipt = await page.request.get(`/api/v1/operations/${operation}`)
  requireStatus(receipt, 200)
  expect(await readJson<{ status: string; resource_id: string }>(receipt)).toMatchObject({
    status: 'completed',
    resource_id: id,
  })
  const audit = await page.request.get(
    `/api/v1/organizations/${org}/audit-events?operation_id=${operation}`,
  )
  requireStatus(audit, 200)
  expect((await readJson<{ items: unknown[] }>(audit)).items).toEqual([
    expect.objectContaining({ action, target_type: 'application', target_id: id }),
  ])
}

test('real organization application lifecycle', async ({ browser, baseURL }) => {
  test.setTimeout(240_000)
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'admin')
    await selectBusinessOrganization(page, required('KEYLO_E2E_ORGANIZATION'))
    const session = await page.request.get('/api/v1/session')
    requireStatus(session, 200)
    const org = (await readJson<Session>(session)).active_organization_id
    const path = `/organizations/${org}/applications`
    const slug = `e2e-${randomUUID()}`
    const name = `Lifecycle ${slug}`
    await page.goto('/organization/applications')
    await page.getByRole('button', { name: '创建应用', exact: true }).click()
    const create = page.getByRole('dialog', { name: '创建应用' })
    await create.getByLabel('应用标识').fill(slug)
    await create.getByLabel('应用名称').fill(name)
    await create.getByLabel('联系邮箱').fill('test@example.com')
    const created = await businessWrite(page, 'POST', path, 201, () =>
      create.getByRole('button', { name: '创建应用' }).click(),
    )
    const item = await readJson<Application>(created)
    expect(item).toMatchObject({ slug, name, status: 'active', contact_email: 'test@example.com' })
    await verifyAudit(page, org, created, 'application.create', item.id)
    const drawer = page.getByRole('dialog', { name: '应用详情' })
    await expect(drawer.getByText(name, { exact: true })).toBeVisible()
    await drawer.getByRole('button', { name: '编辑应用' }).click()
    const edit = page.getByRole('dialog', { name: '编辑应用' })
    await edit.getByLabel('应用名称').fill(`${name} updated`)
    await edit.getByLabel('联系邮箱').fill('')
    const updated = await businessWrite(page, 'PUT', `${path}/${item.id}`, 200, () =>
      edit.getByRole('button', { name: '保存应用' }).click(),
    )
    expect(await readJson<Application>(updated)).toMatchObject({
      name: `${name} updated`,
      contact_email: null,
    })
    await verifyAudit(page, org, updated, 'application.replace', item.id)
    await expect(drawer.getByText(`${name} updated`, { exact: true })).toBeVisible()
    await page.setViewportSize({ width: 320, height: 800 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await drawer.getByRole('button', { name: '停用应用' }).click()
    const status = page.getByRole('dialog', { name: '停用应用' })
    const disabled = await businessWrite(page, 'PUT', `${path}/${item.id}/status`, 200, () =>
      status.getByRole('button', { name: '确认变更状态' }).click(),
    )
    expect(await readJson<Application>(disabled)).toMatchObject({ status: 'disabled' })
    await verifyAudit(page, org, disabled, 'application.disable', item.id)
    await drawer.getByRole('button', { name: '启用应用' }).click()
    const enable = page.getByRole('dialog', { name: '启用应用' })
    const enabled = await businessWrite(page, 'PUT', `${path}/${item.id}/status`, 200, () =>
      enable.getByRole('button', { name: '确认变更状态' }).click(),
    )
    expect(await readJson<Application>(enabled)).toMatchObject({ status: 'active' })
    await verifyAudit(page, org, enabled, 'application.enable', item.id)
  })
})
