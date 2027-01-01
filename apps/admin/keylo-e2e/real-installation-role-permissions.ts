import { randomUUID } from 'node:crypto'

import { test, type Page, type Response } from '@playwright/test'

declare global {
  interface Window {
    keyloSawLoginLayout: boolean
  }
}

import { readJson } from './organization-response'
import { selectBusinessOrganization } from './real-business-browser'
import { requireStatus } from './real-org-browser'
import {
  installPlatformSession,
  platformVerifiedWrite,
  type PlatformTestSession,
} from './real-platform-creation-flow'

type Role = { id: string; name: string; owner_organization_id: string; permissions: string[] }
type Session = { organizations: { id: string; name: string }[]; active_organization_id?: string }

function requireCondition(condition: unknown) {
  if (!condition) {
    throw new Error('组织角色验收结果不一致')
  }
}

/** 仅记录刷新期间是否挂载登录布局，不读取页面内容或凭据。 */
async function watchLoginLayout(page: Page) {
  await page.addInitScript(() => {
    window.keyloSawLoginLayout = false
    const selector = '.auth-brand, input[autocomplete="current-password"]'
    new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof Element && (node.matches(selector) || node.querySelector(selector))) {
            window.keyloSawLoginLayout = true
          }
        }
      }
    }).observe(document, { childList: true, subtree: true })
  })
}

async function requireNoLoginLayout(page: Page) {
  requireCondition(!(await page.evaluate(() => window.keyloSawLoginLayout)))
}

async function selectInstalledOrganization(page: Page) {
  const response = await page.request.get('/api/v1/session')
  requireStatus(response, 200)
  const { organizations } = await readJson<Session>(response)
  requireCondition(organizations.length === 1)
  const [organization] = organizations
  await selectBusinessOrganization(page, organization.name)
  const selected = await page.request.get('/api/v1/session')
  requireStatus(selected, 200)
  requireCondition((await readJson<Session>(selected)).active_organization_id === organization.id)
  return organization.id
}

async function checkWrite(page: Page, org: string, role: Role, response: Response, action: string) {
  const operation = response.request().headers()['idempotency-key']
  requireCondition(operation)
  const audit = await page.request.get(
    `/api/v1/organizations/${encodeURIComponent(org)}/audit-events`,
    {
      params: { operation_id: operation },
    },
  )
  requireStatus(audit, 200)
  const { items } = await readJson<{
    items: { action: string; target_id: string; result: string }[]
  }>(audit)
  requireCondition(
    items.length === 1 &&
      items[0].action === action &&
      items[0].target_id === role.id &&
      items[0].result === 'success',
  )
  const receipt = await page.request.get(`/api/v1/operations/${encodeURIComponent(operation)}`)
  requireStatus(receipt, 200)
  const result = await readJson<{ status: string; resource_id: string }>(receipt)
  requireCondition(result.status === 'completed' && result.resource_id === role.id)
  return operation
}

async function createRole(session: PlatformTestSession, org: string, name: string) {
  const { page } = session
  await page.goto('/organization/roles')
  await page.getByRole('button', { name: '创建角色', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '创建角色', exact: true })
  await dialog.getByLabel('角色名称', { exact: true }).fill(name)
  await dialog.getByRole('checkbox', { name: '查看参数', exact: true }).check()
  const response = await platformVerifiedWrite(
    session,
    'POST',
    `/organizations/${encodeURIComponent(org)}/roles`,
    201,
    () => dialog.getByRole('button', { name: '确认创建', exact: true }).click(),
  )
  const role = await readJson<Role>(response)
  requireCondition(
    role.id &&
      role.name === name &&
      role.owner_organization_id === org &&
      role.permissions.length === 1 &&
      role.permissions[0] === 'organization.parameters.read',
  )
  const detail = page.getByRole('dialog', { name: '角色详情', exact: true })
  await detail.getByText(name, { exact: true }).waitFor()
  await detail.getByRole('button', { name: '关闭', exact: true }).click()
  const operation = await checkWrite(page, org, role, response, 'role.create')
  return { role, operation }
}

async function openRowEditor(page: Page, role: Role) {
  const row = page.getByRole('row').filter({ hasText: role.name })
  await row.getByRole('button', { name: '编辑权限', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '编辑角色', exact: true })
  await dialog.getByRole('checkbox', { name: '查看参数', exact: true }).waitFor()
  return dialog
}

async function editRole(session: PlatformTestSession, org: string, role: Role) {
  const { page } = session
  // 从列表行打开编辑，核对初始权限后移除旧权限并增加新权限。
  await watchLoginLayout(page)
  await page.reload()
  const dialog = await openRowEditor(page, role)
  await requireNoLoginLayout(page)
  const removed = dialog.getByRole('checkbox', { name: '查看参数', exact: true })
  const added = dialog.getByRole('checkbox', { name: '查看字典', exact: true })
  requireCondition((await removed.isChecked()) && !(await added.isChecked()))
  await removed.uncheck()
  await added.check()
  await dialog.getByRole('button', { name: '核对变更', exact: true }).click()
  await dialog.getByText('增加的权限', { exact: true }).waitFor()
  await dialog.getByText('移除的权限', { exact: true }).waitFor()
  const response = await platformVerifiedWrite(
    session,
    'PUT',
    `/organizations/${encodeURIComponent(org)}/roles/${encodeURIComponent(role.id)}`,
    200,
    () => dialog.getByRole('button', { name: '确认保存', exact: true }).click(),
  )
  const updated = await readJson<Role>(response)
  requireCondition(
    updated.id === role.id &&
      updated.name === role.name &&
      updated.owner_organization_id === org &&
      updated.permissions.length === 1 &&
      updated.permissions[0] === 'organization.dictionaries.read',
  )
  const operation = await checkWrite(page, org, updated, response, 'role.replace')
  return { updated, operation }
}

async function checkReloadedRole(page: Page, org: string, role: Role) {
  await page.reload()
  const response = await page.request.get(
    `/api/v1/organizations/${encodeURIComponent(org)}/roles/${encodeURIComponent(role.id)}`,
  )
  requireStatus(response, 200)
  const saved = await readJson<Role>(response)
  requireCondition(
    saved.id === role.id &&
      saved.owner_organization_id === org &&
      saved.name === role.name &&
      saved.permissions.length === 1 &&
      saved.permissions[0] === 'organization.dictionaries.read',
  )
  const dialog = await openRowEditor(page, role)
  await requireNoLoginLayout(page)
  requireCondition(
    !(await dialog.getByRole('checkbox', { name: '查看参数', exact: true }).isChecked()) &&
      (await dialog.getByRole('checkbox', { name: '查看字典', exact: true }).isChecked()),
  )
  await dialog.getByRole('button', { name: '取消', exact: true }).click()
}

test('real installed administrator creates and edits organization role permissions', async ({
  browser,
  baseURL,
}) => {
  test.skip(
    process.env.KEYLO_E2E_REAL !== '1' ||
      process.env.KEYLO_E2E_INSTALLATION_ROLE_PERMISSIONS !== '1',
    '需要独立的全新多组织安装环境',
  )
  test.setTimeout(600_000)
  let stage = '安装并使用验证器登录'
  let context: Awaited<ReturnType<typeof installPlatformSession>>['context'] | undefined
  try {
    const installed = await installPlatformSession(browser, baseURL)
    context = installed.context
    const { session } = installed
    stage = '选择安装创建的组织'
    const org = await selectInstalledOrganization(session.page)
    stage = '复验并创建自定义角色'
    const created = await createRole(session, org, `测试角色 ${randomUUID()}`)
    stage = '从列表行复验并替换权限'
    const edited = await editRole(session, org, created.role)
    requireCondition(created.operation !== edited.operation)
    stage = '刷新并核对已移除和新增的权限'
    await checkReloadedRole(session.page, org, edited.updated)
  } catch {
    throw new Error(`真实安装组织角色验收失败，阶段：${stage}`)
  } finally {
    await context?.close()
  }
})
