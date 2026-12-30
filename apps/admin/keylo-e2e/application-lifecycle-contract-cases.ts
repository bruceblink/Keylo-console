import { expect, type Page } from '@playwright/test'

import { ApplicationLifecycleContract } from './application-lifecycle-contract-server'
import { failure } from './contract-server'
import { test } from './org-contract-cases'
import { orgPath } from './org-contract-server'
import { finishStepUp, orgLogin } from './org-contract-ui'

const input = {
  slug: 'console-app',
  name: 'Console application',
  kind: 'web' as const,
  description: null,
  contact_email: null,
  api_base_url: null,
}

async function open(page: Page) {
  await orgLogin(page)
  await page.goto('/organization/applications')
  await expect(page.getByRole('heading', { name: '组织应用' })).toBeVisible()
}

test('application lifecycle validates, creates, edits and changes status with verification', async ({
  page,
  orgApi,
}) => {
  const state = new ApplicationLifecycleContract(orgApi)
  orgApi.stepUp = true
  await open(page)
  await page.getByRole('button', { name: '创建应用', exact: true }).click()
  const create = page.getByRole('dialog', { name: '创建应用' })
  await create.getByRole('button', { name: '创建应用' }).click()
  await expect(create.getByText('请检查此字段的格式和长度。')).toHaveCount(2)
  await create.getByLabel('应用标识').fill(input.slug)
  await create.getByLabel('应用名称').fill(input.name)
  await create.getByLabel('联系邮箱').fill('admin@example.com')
  await create.getByLabel('API 基础地址').fill('https://example.com/api')
  await create.getByRole('button', { name: '创建应用' }).click()
  await finishStepUp(page)
  const drawer = page.getByRole('dialog', { name: '应用详情' })
  await expect(drawer.getByText('admin@example.com')).toBeVisible()
  expect(state.writes[1]).toEqual({ ...state.writes[0], proof: 'org-proof' })
  orgApi.stepUp = false
  await drawer.getByRole('button', { name: '编辑应用' }).click()
  const edit = page.getByRole('dialog', { name: '编辑应用' })
  await edit.getByLabel('应用名称').fill('Changed application')
  await edit.getByLabel('联系邮箱').fill('')
  await edit.getByRole('button', { name: '保存应用' }).click()
  await expect(drawer.getByText('Changed application')).toBeVisible()
  expect(state.items[0]?.contact_email).toBeNull()
  await drawer.getByRole('button', { name: '停用应用' }).click()
  const status = page.getByRole('dialog', { name: '停用应用' })
  await expect(status.getByText('目标状态 · 已停用')).toBeVisible()
  await status.getByRole('button', { name: '确认变更状态' }).click()
  await drawer.getByRole('button', { name: '启用应用' }).click()
  await page
    .getByRole('dialog', { name: '启用应用' })
    .getByRole('button', { name: '确认变更状态' })
    .click()
  await expect(drawer.getByRole('button', { name: '停用应用' })).toBeVisible()
  expect(state.items[0]?.status).toBe('active')
})

test('application conflict requires reviewing the latest version before saving', async ({
  page,
  orgApi,
}) => {
  const state = new ApplicationLifecycleContract(orgApi)
  const item = state.add(input)
  await open(page)
  await page
    .getByRole('button', { name: input.name, exact: true })
    .filter({ visible: true })
    .click()
  const drawer = page.getByRole('dialog', { name: '应用详情' })
  await drawer.getByRole('button', { name: '编辑应用' }).click()
  const edit = page.getByRole('dialog', { name: '编辑应用' })
  await edit.getByLabel('应用名称').fill('My draft')
  item.name = 'Concurrent change'
  state.nextFailure = { status: 412, code: 'version_conflict' }
  await edit.getByRole('button', { name: '保存应用' }).click()
  await expect(edit.getByText('Concurrent change')).toBeVisible()
  await expect(edit.getByRole('button', { name: '保存应用' })).toBeDisabled()
  await edit.getByRole('button', { name: '已核对最新版本' }).click()
  await expect(edit.getByLabel('应用名称')).toHaveValue('My draft')
  await edit.getByRole('button', { name: '保存应用' }).click()
  await expect(drawer.getByText('My draft')).toBeVisible()
  expect(state.writes).toHaveLength(2)
  expect(state.writes[0]?.match).not.toBe(state.writes[1]?.match)
})

test('uncertain application write reads the original receipt without resubmitting', async ({
  page,
  orgApi,
}) => {
  const state = new ApplicationLifecycleContract(orgApi)
  state.add(input)
  let reads = 0
  orgApi.override('PUT', `${orgPath}/applications/app-1/status`, (request) => {
    const id = request.headers()['idempotency-key']!
    orgApi.override('GET', `/operations/${id}`, () => {
      reads++
      return reads === 1
        ? failure(404, 'not_found')
        : {
            status: 200,
            json: {
              operation_id: id,
              status: 'completed',
              resource_id: 'app-1',
              audit_event_id: 'event-1',
            },
          }
    })
    return failure(503, 'unavailable')
  })
  await open(page)
  await page
    .getByRole('button', { name: input.name, exact: true })
    .filter({ visible: true })
    .click()
  await page
    .getByRole('dialog', { name: '应用详情' })
    .getByRole('button', { name: '停用应用' })
    .click()
  const dialog = page.getByRole('dialog', { name: '停用应用' })
  await dialog.getByRole('button', { name: '确认变更状态' }).click()
  await dialog.getByRole('button', { name: '查询结果' }).click()
  await expect(dialog).toHaveCount(0)
  expect(
    orgApi.calls.filter((call) => call === `PUT /api/v1${orgPath}/applications/app-1/status`),
  ).toHaveLength(1)
  expect(reads).toBe(2)
})

test('application lifecycle respects read-only access and archived records', async ({
  page,
  orgApi,
}) => {
  const state = new ApplicationLifecycleContract(orgApi)
  const archived = state.add(input)
  archived.status = 'archived'
  orgApi.permissions = ['organization.applications.read']
  await open(page)
  await expect(page.getByText(input.name).filter({ visible: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '创建应用' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: input.name })).toHaveCount(0)
  orgApi.permissions.push('organization.applications.write')
  await page.reload()
  await page.getByRole('button', { name: input.name }).filter({ visible: true }).click()
  const drawer = page.getByRole('dialog', { name: '应用详情' })
  await expect(drawer.getByText('已归档的应用不能编辑或启停。')).toBeVisible()
  await expect(drawer.getByRole('button', { name: '编辑应用' })).toHaveCount(0)
  await expect(drawer.getByRole('button', { name: /启用应用|停用应用/ })).toHaveCount(0)
})

test('application creation handles duplicate slug and narrow English layout', async ({
  page,
  orgApi,
}) => {
  const state = new ApplicationLifecycleContract(orgApi)
  state.add(input)
  await open(page)
  await page.getByRole('button', { name: '创建应用' }).click()
  const create = page.getByRole('dialog', { name: '创建应用' })
  await create.getByLabel('应用标识').fill(input.slug)
  await create.getByLabel('应用名称').fill('Another application')
  await create.getByRole('button', { name: '创建应用' }).click()
  await expect(create.getByText('此应用标识已存在，请使用其他标识。')).toBeVisible()
  await create.getByRole('button', { name: '取消' }).click()
  await page.getByRole('button', { name: '切换语言' }).click()
  await page.getByRole('menuitem', { name: 'English' }).click()
  await page.setViewportSize({ width: 320, height: 800 })
  await expect(page.getByRole('heading', { name: 'Organization applications' })).toBeVisible()
  await page.getByRole('button', { name: 'Create application' }).click()
  await expect(
    page.getByRole('dialog', { name: 'Create application' }).getByLabel('Application slug'),
  ).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
