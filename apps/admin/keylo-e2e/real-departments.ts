import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test, type Page, type TestInfo } from '@playwright/test'

import { readJson } from './organization-response'
import {
  businessLogin,
  businessStep,
  businessWrite,
  selectBusinessOrganization,
  withBusinessPage,
} from './real-business-browser'
import { required, requireStatus, responseFor } from './real-org-browser'

type Department = {
  id: string
  code: string
  name: string
  parent_id: string | null
  status: string
}
type Session = { active_organization_id: string }
type Audit = { items: { action: string; target_type: string; target_id: string }[] }

async function organization(page: Page) {
  await selectBusinessOrganization(page, required('KEYLO_E2E_ORGANIZATION'))
  const response = await page.request.get('/api/v1/session')
  requireStatus(response, 200)
  return (await readJson<Session>(response)).active_organization_id
}

async function create(page: Page, org: string, code: string, name: string, child = false) {
  await page.getByRole('button', { name: child ? '新建下级' : '新建部门', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '新建部门' })
  await dialog.getByLabel('部门编码', { exact: true }).fill(code)
  await dialog.getByLabel('部门名称', { exact: true }).fill(name)
  const response = await businessWrite(page, 'POST', `/organizations/${org}/departments`, 201, () =>
    dialog.getByRole('button', { name: '确认新建' }).click(),
  )
  const item = await readJson<Department>(response)
  await expect(
    page.getByRole('dialog', { name: '部门详情' }).getByText(code, { exact: true }),
  ).toBeVisible()
  return { item, response }
}

async function screenshot(page: Page, info: TestInfo, width: number) {
  await page.setViewportSize({ width, height: width === 320 ? 800 : 900 })
  await expect(page.getByRole('heading', { name: '组织部门' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await mkdir(info.project.outputDir, { recursive: true })
  const path = join(info.project.outputDir, `departments-${width}.png`)
  await page.screenshot({ path, animations: 'disabled' })
  await info.attach(`departments-${width}`, { path, contentType: 'image/png' })
}

async function audit(page: Page, org: string, operation: string, action: string, id: string) {
  const response = await page.request.get(
    `/api/v1/organizations/${org}/audit-events?operation_id=${operation}`,
  )
  requireStatus(response, 200)
  const data = await readJson<Audit>(response)
  expect(data.items).toHaveLength(1)
  expect(data.items[0]).toMatchObject({ action, target_type: 'department', target_id: id })
  requireStatus(await page.request.get(`/api/v1/operations/${operation}`), 200)
}

test('real organization departments lifecycle and permissions', async ({
  browser,
  baseURL,
}, info) => {
  test.setTimeout(300_000)
  await withBusinessPage(browser, baseURL, async (admin) => {
    await businessLogin(admin, 'admin')
    const org = await organization(admin)
    const suffix = randomUUID()
    await admin.goto('/organization/departments')
    const root = await businessStep(admin, '新建上级部门', () =>
      create(admin, org, `r_${suffix}`, `测试上级 ${suffix}`),
    )
    const child = await businessStep(admin, '新建下级部门', () =>
      create(admin, org, `c_${suffix}`, `测试下级 ${suffix}`, true),
    )
    expect(child.item.parent_id).toBe(root.item.id)
    const drawer = admin.getByRole('dialog', { name: '部门详情' })
    await drawer.getByRole('button', { name: '关闭' }).click()
    await businessStep(admin, '核对部门布局', async () => {
      await screenshot(admin, info, 1647)
      await screenshot(admin, info, 320)
      await admin.setViewportSize({ width: 1647, height: 900 })
    })
    await businessStep(admin, '核对停用限制', async () => {
      await admin.getByRole('button', { name: root.item.name, exact: true }).click()
      await drawer.getByRole('button', { name: '停用部门' }).click()
      const dialog = admin.getByRole('dialog', { name: '停用部门' })
      const response = await responseFor(
        admin,
        'PUT',
        `/organizations/${org}/departments/${root.item.id}/status`,
        () => dialog.getByRole('button', { name: '确认停用' }).click(),
      )
      requireStatus(response, 409)
      await expect(
        dialog.getByRole('alert').filter({
          hasText: '当前部门层级或状态不允许此操作，请检查上级和下级部门。',
        }),
      ).toBeVisible()
      await expect(
        dialog.getByText('当前公告状态不允许此操作。请刷新后选择可用操作。', { exact: true }),
      ).toHaveCount(0)
      await dialog.getByRole('button', { name: '取消' }).click()
      await drawer.getByRole('button', { name: '查看下级' }).click()
      await expect(admin.getByRole('button', { name: '返回上级' })).toBeVisible()
    })
    const edit = await businessStep(admin, '编辑部门层级', async () => {
      await admin.getByRole('button', { name: child.item.name, exact: true }).click()
      await drawer.getByRole('button', { name: '编辑部门' }).click()
      const dialog = admin.getByRole('dialog', { name: '编辑部门' })
      await dialog.getByRole('button', { name: '无上级部门' }).click()
      return businessWrite(
        admin,
        'PUT',
        `/organizations/${org}/departments/${child.item.id}`,
        200,
        () => dialog.getByRole('button', { name: '保存部门' }).click(),
      )
    })
    await drawer.getByRole('button', { name: '关闭' }).click()
    const status = await businessStep(admin, '停用并启用部门', async () => {
      await admin.getByRole('button', { name: '返回上级' }).click()
      await admin.getByRole('button', { name: root.item.name, exact: true }).click()
      await drawer.getByRole('button', { name: '停用部门' }).click()
      const disabled = await businessWrite(
        admin,
        'PUT',
        `/organizations/${org}/departments/${root.item.id}/status`,
        200,
        () =>
          admin
            .getByRole('dialog', { name: '停用部门' })
            .getByRole('button', { name: '确认停用' })
            .click(),
      )
      await drawer.getByRole('button', { name: '启用部门' }).click()
      const enabled = await businessWrite(
        admin,
        'PUT',
        `/organizations/${org}/departments/${root.item.id}/status`,
        200,
        () =>
          admin
            .getByRole('dialog', { name: '启用部门' })
            .getByRole('button', { name: '确认启用' })
            .click(),
      )
      return { disabled, enabled }
    })
    await businessStep(admin, '核对部门审计', async () => {
      const events = [
        [root.response, 'department.create', root.item.id],
        [child.response, 'department.create', child.item.id],
        [edit, 'department.replace', child.item.id],
        [status.disabled, 'department.disable', root.item.id],
        [status.enabled, 'department.enable', root.item.id],
      ] as const
      await Promise.all(
        events.map(async ([response, action, id]) => {
          const operation = response.request().headers()['idempotency-key']
          if (!operation) {
            throw new Error('缺少操作 ID')
          }
          await audit(admin, org, operation, action, id)
        }),
      )
    })
    await withBusinessPage(browser, baseURL, async (member) => {
      await businessLogin(member, 'member')
      await businessStep(member, '核对普通成员权限', async () => {
        await selectBusinessOrganization(member, required('KEYLO_E2E_ORGANIZATION'))
        requireStatus(await member.request.get(`/api/v1/organizations/${org}/departments`), 403)
      })
    })
  })
})
