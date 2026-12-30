import { randomUUID } from 'node:crypto'

import { expect, test, type Page } from '@playwright/test'

import { readJson } from './organization-response'
import {
  businessLogin,
  businessStep,
  businessWrite,
  selectBusinessOrganization,
  withBusinessPage,
} from './real-business-browser'
import { required, requireStatus, responseFor } from './real-org-browser'
import { realViewport } from './real-viewport'

type Role = { id: string; name: string; permissions: string[] }
type AuditPage = {
  items: {
    action: string
    target_id: string
    role_definition_change?: { before: string[]; after: string[] }
  }[]
}

async function createRole(page: Page, org: string, name: string) {
  await page.goto('/organization/roles')
  await page.getByRole('button', { name: '创建角色', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '创建角色' })
  await dialog.getByLabel('角色名称', { exact: true }).fill(name)
  await dialog.getByRole('checkbox', { name: '查看参数', exact: true }).check()
  const response = await businessWrite(page, 'POST', `/organizations/${org}/roles`, 201, () =>
    dialog.getByRole('button', { name: '确认创建', exact: true }).click(),
  )
  return readJson<Role>(response)
}

async function editRole(page: Page, org: string, role: Role) {
  const detail = page.getByRole('dialog', { name: '角色详情' })
  await detail.getByRole('button', { name: '编辑角色', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '编辑角色' })
  await dialog.getByRole('checkbox', { name: '查看参数', exact: true }).uncheck()
  await dialog.getByRole('checkbox', { name: '查看字典', exact: true }).check()
  await dialog.getByRole('button', { name: '核对变更', exact: true }).click()
  const response = await businessWrite(
    page,
    'PUT',
    `/organizations/${org}/roles/${role.id}`,
    200,
    () => dialog.getByRole('button', { name: '确认保存', exact: true }).click(),
  )
  expect(await readJson<Role>(response)).toMatchObject({
    permissions: ['organization.dictionaries.read'],
  })
  const operation = await response.request().headerValue('idempotency-key')
  if (!operation) {
    throw new Error('编辑操作缺少 ID')
  }
  return operation
}

async function checkAudit(page: Page, org: string, role: Role, operation: string) {
  const path = `/organizations/${org}/audit-events`
  await page.goto('/organization/audit')
  await page.getByLabel('操作 ID', { exact: true }).fill(operation)
  await page.getByLabel('动作代码', { exact: true }).fill('role.replace')
  const response = await responseFor(page, 'GET', path, () =>
    page.getByRole('button', { name: '查询', exact: true }).click(),
  )
  requireStatus(response, 200)
  const data = await readJson<AuditPage>(response)
  expect(data.items).toHaveLength(1)
  expect(data.items[0]).toMatchObject({
    action: 'role.replace',
    target_id: role.id,
    role_definition_change: {
      before: ['organization.parameters.read'],
      after: ['organization.dictionaries.read'],
    },
  })
  await page
    .getByRole('row')
    .filter({ hasText: '编辑组织角色' })
    .getByRole('button', { name: '查看详情' })
    .click()
  const dialog = page.getByRole('dialog', { name: '审计详情' })
  await Promise.all(
    ['变更前权限', '变更后权限', '增加的权限', '移除的权限'].map((label) =>
      expect(dialog.getByText(label, { exact: true })).toBeVisible(),
    ),
  )
  await expect(dialog.getByText('查看参数', { exact: true })).toHaveCount(2)
  await expect(dialog.getByText('查看字典', { exact: true })).toHaveCount(2)
  await checkAuditLayout(page)
}

async function checkAuditLayout(page: Page) {
  const dialog = page.getByRole('dialog', { name: '审计详情' })
  await expect(dialog).toBeInViewport({ ratio: 1 })
  try {
    await page.setViewportSize({ width: 320, height: 800 })
    await expect(dialog).toBeInViewport({ ratio: 1 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    async function checkLabel(label: string) {
      const heading = dialog.getByText(label, { exact: true })
      await heading.scrollIntoViewIfNeeded()
      await expect(heading).toBeInViewport({ ratio: 1 })
    }
    await checkLabel('变更前权限')
    await checkLabel('变更后权限')
    await checkLabel('增加的权限')
    await checkLabel('移除的权限')
  } finally {
    await page.setViewportSize(realViewport)
  }
}

async function disableRole(page: Page, org: string, role: Role) {
  await page.goto('/organization/roles')
  await page.getByRole('button', { name: `查看角色详情 ${role.name}`, exact: true }).click()
  await page
    .getByRole('dialog', { name: '角色详情' })
    .getByRole('button', { name: '停用角色' })
    .click()
  const dialog = page.getByRole('dialog', { name: '停用角色' })
  await businessWrite(page, 'PUT', `/organizations/${org}/roles/${role.id}/status`, 200, () =>
    dialog.getByRole('button', { name: '确认停用' }).click(),
  )
}

test('real organization role permission audit', async ({ browser, baseURL }) => {
  test.skip(process.env.KEYLO_E2E_ROLE_PERMISSION_AUDIT !== '1', '需要隔离组织的角色审计测试入口')
  test.setTimeout(300_000)
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'admin')
    await selectBusinessOrganization(page, required('KEYLO_E2E_ORGANIZATION'))
    const response = await page.request.get('/api/v1/session')
    requireStatus(response, 200)
    const { active_organization_id: org } = await readJson<{ active_organization_id: string }>(
      response,
    )
    if (!org) {
      throw new Error('测试管理员未选择组织')
    }
    const role = await businessStep(page, '创建测试角色', () =>
      createRole(page, org, `测试审计 ${randomUUID()}`),
    )
    try {
      const operation = await businessStep(page, '编辑角色权限', () => editRole(page, org, role))
      await businessStep(page, '核对审计快照和详情', () => checkAudit(page, org, role, operation))
    } finally {
      await businessStep(page, '停用测试角色', () => disableRole(page, org, role))
    }
  })
})
