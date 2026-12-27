import { expect, type Page, type Request } from '@playwright/test'

import { failure } from './contract-server'
import { test } from './org-contract-cases'
import type { OrgContractServer } from './org-contract-server'
import { finishStepUp, orgLogin } from './org-contract-ui'

const path = '/account/profile'

async function open(page: Page) {
  await orgLogin(page)
  await page.goto('/setup/account')
  await expect(page.getByRole('heading', { name: '个人资料', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: '账号安全', exact: true })).toBeVisible()
}

async function edit(page: Page, name: string) {
  await page.getByRole('button', { name: '编辑显示名称' }).click()
  const dialog = page.getByRole('dialog', { name: '编辑显示名称' })
  await dialog.getByLabel('显示名称', { exact: true }).fill(name)
  await dialog.getByRole('button', { name: '保存显示名称' }).click()
  return dialog
}

function record(request: Request) {
  const headers = request.headers()
  return {
    key: headers['idempotency-key'],
    match: headers['if-match'],
    proof: headers['x-step-up-proof'],
    body: request.postDataJSON() as unknown,
  }
}

function saved(api: OrgContractServer, name: string | null) {
  api.displayName = name
  api.profileVersion++
  return {
    status: 200,
    json: { user_id: 'user-one' },
    headers: { ETag: `"${api.profileVersion.toString(16).padStart(64, '0')}"` },
  }
}

test('personal profile edits, switches organization and restores the default', async ({
  page,
  orgApi,
}) => {
  await open(page)
  await expect(page.getByText('使用登录用户名', { exact: true })).toBeVisible()
  await expect(page.getByRole('main').getByText('Test administrator', { exact: true })).toHaveCount(
    1,
  )
  const viewport = page.viewportSize()
  await page.setViewportSize({ width: 375, height: 800 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  if (viewport) {
    await page.setViewportSize(viewport)
  }
  const dialog = await edit(page, '测试显示名称')
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText('测试显示名称', { exact: true }).first()).toBeVisible()
  expect(orgApi.displayName).toBe('测试显示名称')
  await page.getByLabel('当前组织', { exact: true }).selectOption('org-second')
  await page.getByRole('button', { name: '切换组织' }).click()
  await expect(page.getByText('测试显示名称', { exact: true }).first()).toBeVisible()
  await page.reload()
  await expect(page.getByText('测试显示名称', { exact: true }).first()).toBeVisible()
  await page.getByRole('button', { name: '恢复默认' }).click()
  const reset = page.getByRole('dialog', { name: '恢复默认显示名称' })
  await reset.getByRole('button', { name: '取消' }).click()
  expect(orgApi.displayName).toBe('测试显示名称')
  await page.getByRole('button', { name: '恢复默认' }).click()
  await reset.getByRole('button', { name: '确认恢复' }).click()
  await expect(reset).toHaveCount(0)
  await expect(page.getByText('使用登录用户名', { exact: true })).toBeVisible()
  expect(orgApi.displayName).toBeNull()
  expect(orgApi.calls.filter((call) => call === 'PUT /api/v1/account/profile')).toHaveLength(2)
})

test('personal profile conflict reloads the latest value before another write', async ({
  page,
  orgApi,
}) => {
  const writes: ReturnType<typeof record>[] = []
  orgApi.override('PUT', path, (request) => {
    writes.push(record(request))
    if (writes.length === 1) {
      orgApi.displayName = '远端名称'
      orgApi.profileVersion++
      return failure(412, 'version_conflict')
    }
    return saved(orgApi, '重新填写')
  })
  await open(page)
  const dialog = await edit(page, '旧草稿')
  await expect(dialog.getByText('资料已变化，请重新核对后保存。')).toBeVisible()
  await dialog.getByRole('button', { name: '重新核对' }).click()
  await expect(dialog.getByLabel('显示名称', { exact: true })).toHaveValue('远端名称')
  await expect(dialog.getByText('已载入最新资料，请重新填写需要修改的名称。')).toBeVisible()
  expect(writes).toHaveLength(1)
  await dialog.getByLabel('显示名称', { exact: true }).fill('重新填写')
  await dialog.getByRole('button', { name: '保存显示名称' }).click()
  await expect(dialog).toHaveCount(0)
  expect(writes).toHaveLength(2)
  expect(writes[1]?.key).not.toBe(writes[0]?.key)
  expect(writes[1]?.match).not.toBe(writes[0]?.match)
})

test('personal profile verification preserves the original write', async ({ page, orgApi }) => {
  const writes: ReturnType<typeof record>[] = []
  orgApi.override('PUT', path, (request) => {
    const entry = record(request)
    writes.push(entry)
    return entry.proof
      ? saved(orgApi, '复验名称')
      : failure(428, 'step_up_required', { verification_id: 'verify-org' })
  })
  await open(page)
  const dialog = await edit(page, '复验名称')
  await finishStepUp(page)
  await expect.poll(() => writes.length).toBe(2)
  await expect(dialog).toHaveCount(0)
  expect(writes).toHaveLength(2)
  expect(writes[1]).toEqual({ ...writes[0], proof: 'org-proof' })
})

test('uncertain personal profile write queries its original receipt without another write', async ({
  page,
  orgApi,
}) => {
  const writes: ReturnType<typeof record>[] = []
  const reads: string[] = []
  orgApi.override('PUT', path, (request) => {
    const entry = record(request)
    writes.push(entry)
    if (!entry.key) {
      throw new Error('缺少操作 ID')
    }
    const key = entry.key
    orgApi.override('GET', `/operations/${key}`, () => {
      reads.push(key)
      return reads.length === 1
        ? failure(404, 'not_found')
        : {
            status: 200,
            json: {
              operation_id: key,
              status: 'completed',
              resource_id: 'user-one',
              audit_event_id: 'event-one',
            },
          }
    })
    saved(orgApi, '已完成名称')
    return failure(503, 'unavailable')
  })
  await open(page)
  const dialog = await edit(page, '已完成名称')
  await expect.poll(() => reads.length).toBeGreaterThan(0)
  await dialog.getByRole('button', { name: '查询结果', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  expect(writes).toHaveLength(1)
  expect(reads.length).toBeGreaterThan(1)
  expect(reads.every((key) => key === writes[0]?.key)).toBe(true)
})
