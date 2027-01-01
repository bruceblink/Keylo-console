import { expect, type Page } from '@playwright/test'

import { failure } from './contract-server'
import { test } from './org-contract-cases'
import { etag, nextEtag, type OrgContractServer } from './org-contract-server'
import { orgLogin } from './org-contract-ui'

const path = '/platform/workload-identities'
const ids = ['workload-disable', 'workload-revoke'] as const

function install(api: OrgContractServer) {
  api.modules = ['organization-management', 'resources']
  api.platformPermissions = [
    'platform.workload_identities.read',
    'platform.workload_identities.write',
  ]
  const bindings = ids.map((id) => ({
    id,
    principal_id: 'principal-1',
    principal_type: 'service',
    trust_domain: 'example.test',
    workload_path: '/service/api',
    status: 'active',
    not_before: '2026-01-01T00:00:00Z',
    not_after: '2027-01-01T00:00:00Z',
  }))
  const versions = new Map<string, string>(ids.map((id) => [id, etag]))
  let error: { status: number; code: string } | undefined
  api.override('GET', path, () => ({
    status: 200,
    json: { items: bindings, pagination: { page: 1, page_size: 20, total: 2, total_pages: 1 } },
  }))
  for (const binding of bindings) {
    api.override('GET', `${path}/${binding.id}`, () => ({
      status: 200,
      headers: { ETag: versions.get(binding.id)! },
      json: binding,
    }))
    api.override('PUT', `${path}/${binding.id}/status`, (request) => {
      const headers = request.headers()
      const body = request.postDataJSON() as { status: string; reason?: string }
      api.writes.push({
        path: `/api/v1${path}/${binding.id}/status`,
        key: headers['idempotency-key'],
        match: headers['if-match'],
        proof: headers['x-step-up-proof'],
        body,
      })
      if (
        !headers['idempotency-key'] ||
        headers['if-match'] !== versions.get(binding.id) ||
        !['disabled', 'revoked'].includes(body.status) ||
        Object.keys(body).length > (body.reason ? 2 : 1)
      ) {
        return failure(400, 'validation_failed')
      }
      if (api.stepUp && !headers['x-step-up-proof']) {
        return failure(428, 'step_up_required', { verification_id: 'verify-org' })
      }
      if (error) {
        if (error.status === 412 || error.code === 'invalid_transition') {
          versions.set(binding.id, nextEtag)
          binding.status = 'disabled'
        }
        return failure(error.status, error.code)
      }
      if (api.stepUp && headers['x-step-up-proof'] !== 'org-proof') {
        return failure(403, 'permission_denied')
      }
      binding.status = body.status
      versions.set(binding.id, nextEtag)
      return { status: 200, headers: { ETag: nextEtag }, json: binding }
    })
  }
  return {
    fail: (value: typeof error) => {
      error = value
    },
  }
}

async function open(page: Page, id: string, login = true) {
  if (login) {
    await orgLogin(page)
  }
  await page.goto('/platform/certificates/workload-identities')
  await page.getByRole('button', { name: `查看工作负载身份详情 ${id}`, exact: true }).press('Enter')
  const drawer = page.getByRole('dialog', { name: '工作负载身份详情' })
  await expect(drawer.getByText(id, { exact: true })).toBeVisible()
  return drawer
}

for (const [id, action, confirm, status] of [
  [ids[0], '停用绑定', '确认停用', 'disabled'],
  [ids[1], '撤销绑定', '确认撤销', 'revoked'],
] as const) {
  test(`platform workload identity ${status} confirms the target and original request`, async ({
    page,
    orgApi,
  }) => {
    install(orgApi)
    orgApi.stepUp = true
    const drawer = await open(page, id)
    await page.setViewportSize({ width: 320, height: 800 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await drawer.getByRole('button', { name: action }).click()
    const form = drawer.locator('form')
    await expect(form.getByText('principal-1', { exact: true })).toBeVisible()
    await expect(form.getByText('example.test', { exact: true })).toBeVisible()
    await expect(form.getByText('/service/api', { exact: true })).toBeVisible()
    await expect(drawer.getByRole('button', { name: '取消' })).toBeFocused()
    await drawer.getByLabel('操作原因（可选）').fill('界'.repeat(683))
    await drawer.getByRole('button', { name: confirm }).click()
    await expect(drawer.getByRole('alert')).toBeVisible()
    expect(orgApi.writes).toHaveLength(0)
    await drawer.getByRole('button', { name: '取消' }).click()
    await drawer.getByRole('button', { name: action }).click()
    await expect(drawer.getByLabel('操作原因（可选）')).toHaveValue('')
    await drawer.getByLabel('操作原因（可选）').fill('  合成原因  ')
    await drawer.getByRole('button', { name: confirm }).click()
    const verification = page.getByRole('dialog', { name: '确认敏感操作' })
    await verification.getByLabel('验证码').fill('123456')
    await verification.getByRole('button', { name: '完成验证' }).click()
    await expect(verification).toHaveCount(0)
    await expect(
      drawer.getByText(status === 'disabled' ? '已停用' : '已撤销', { exact: true }),
    ).toBeVisible()
    await expect(drawer.getByRole('button', { name: action })).toHaveCount(0)
    expect(orgApi.writes).toHaveLength(2)
    expect(orgApi.writes[0]?.body).toEqual({ status, reason: '合成原因' })
    expect(orgApi.writes[1]).toEqual({ ...orgApi.writes[0], proof: 'org-proof' })
  })
}

test('platform workload identity status requires read and write permissions', async ({
  page,
  orgApi,
}) => {
  install(orgApi)
  orgApi.platformPermissions = ['platform.workload_identities.read']
  await orgLogin(page)
  await page.goto('/platform/certificates/workload-identities')
  await expect(page.getByText(ids[0], { exact: true }).filter({ visible: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /查看工作负载身份详情/ })).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(0)
})

test('platform workload identity status refreshes conflicts and recovers original receipt', async ({
  page,
  orgApi,
}) => {
  const state = install(orgApi)
  state.fail({ status: 412, code: 'version_conflict' })
  const drawer = await open(page, ids[0])
  await drawer.getByRole('button', { name: '停用绑定' }).click()
  await drawer.getByRole('button', { name: '确认停用' }).click()
  await expect(drawer.getByText('记录已变化。请核对最新内容后重新确认。')).toBeVisible()
  await expect(drawer.getByRole('button', { name: '确认停用' })).toHaveCount(0)
  const second = await open(page, ids[1], false)
  state.fail({ status: 503, code: 'unavailable' })
  orgApi.receiptStatus = 'unavailable'
  await second.getByRole('button', { name: '撤销绑定' }).click()
  await second.getByRole('button', { name: '确认撤销' }).click()
  const query = second.getByRole('button', { name: '查询结果' })
  await expect(query).toBeEnabled()
  const key = orgApi.writes[1]?.key
  orgApi.receiptStatus = 'completed'
  await query.click()
  await expect
    .poll(() => orgApi.reads.filter((read) => read === `/operations/${key}`).length)
    .toBeGreaterThan(0)
  expect(orgApi.writes).toHaveLength(2)
})

test('platform workload identity status clears confirmation on permission revocation', async ({
  page,
  orgApi,
}) => {
  const state = install(orgApi)
  const drawer = await open(page, ids[0])
  await drawer.getByRole('button', { name: '停用绑定' }).click()
  orgApi.platformPermissions = ['platform.workload_identities.read']
  state.fail({ status: 403, code: 'permission_denied' })
  await drawer.getByRole('button', { name: '确认停用' }).click()
  await expect(drawer).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(1)
})
