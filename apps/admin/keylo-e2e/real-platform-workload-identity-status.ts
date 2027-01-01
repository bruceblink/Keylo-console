import { expect, test, type Page } from '@playwright/test'

import { readJson } from './organization-response'
import {
  businessLogin,
  businessStep,
  businessWrite,
  withBusinessPage,
} from './real-business-browser'
import { required, requireStatus, responseFor } from './real-org-browser'

type Binding = { id: string; status: string }
const path = '/platform/workload-identities'
const reason = '合成绑定验收原因'

async function audit(page: Page, id: string, operation: string, action: string) {
  const response = await page.request.get('/api/v1/platform/audit-events', {
    params: { operation_id: operation },
  })
  requireStatus(response, 200)
  const events = await readJson<{
    items: { action: string; target_type: string; target_id: string; operation_id: string }[]
  }>(response)
  expect(
    events.items.some(
      (event) =>
        event.action === action &&
        event.target_type === 'workload_identity' &&
        event.target_id === id &&
        event.operation_id === operation,
    ),
  ).toBe(true)
  expect(JSON.stringify(events).includes(reason)).toBe(false)
  const receipt = await page.request.get(`/api/v1/operations/${operation}`)
  requireStatus(receipt, 200)
  const result = await readJson<{ status: string; resource_id: string }>(receipt)
  expect(result.status).toBe('completed')
  expect(result.resource_id).toBe(id)
  expect(JSON.stringify(result).includes(reason)).toBe(false)
}

async function change(page: Page, id: string, status: 'disabled' | 'revoked') {
  const disabling = status === 'disabled'
  await page.goto('/platform/certificates/workload-identities')
  const response = await responseFor(page, 'GET', `${path}/${encodeURIComponent(id)}`, () =>
    page.getByRole('button', { name: `查看工作负载身份详情 ${id}`, exact: true }).press('Enter'),
  )
  requireStatus(response, 200)
  const binding = await readJson<Binding>(response)
  expect(binding.id).toBe(id)
  expect(binding.status).toBe('active')
  const etag = response.headers().etag
  expect(etag).toMatch(/^"[0-9a-f]{64}"$/)
  const drawer = page.getByRole('dialog', { name: '工作负载身份详情' })
  const action = disabling ? '停用绑定' : '撤销绑定'
  await drawer.getByRole('button', { name: action }).click()
  await expect(drawer.getByText(disabling ? /停用后无法恢复/ : /撤销后无法恢复/)).toBeVisible()
  await drawer.getByRole('button', { name: '取消' }).click()
  await drawer.getByRole('button', { name: action }).click()
  await drawer.getByLabel('操作原因（可选）').fill(reason)
  const written = await businessWrite(
    page,
    'PUT',
    `${path}/${encodeURIComponent(id)}/status`,
    200,
    () => drawer.getByRole('button', { name: disabling ? '确认停用' : '确认撤销' }).click(),
    true,
  )
  const request = written.request()
  const headers = request.headers()
  const updated = written.headers().etag
  const operation = headers['idempotency-key']
  expect(headers['if-match']).toBe(etag)
  expect(updated).toMatch(/^"[0-9a-f]{64}"$/)
  expect(updated).not.toBe(etag)
  expect(Boolean(headers['x-step-up-proof'] && operation)).toBe(true)
  const body = request.postDataJSON() as { status: string; reason?: string }
  expect(body.status === status && body.reason === reason && Object.keys(body).length === 2).toBe(
    true,
  )
  const result = await readJson<Binding>(written)
  expect(result.id).toBe(id)
  expect(result.status).toBe(status)
  expect(Object.keys(result)).toHaveLength(8)
  expect(JSON.stringify(result).includes(reason)).toBe(false)
  await expect(page.getByRole('dialog', { name: '确认敏感操作' })).toHaveCount(0)
  await expect(drawer.getByText(disabling ? '已停用' : '已撤销', { exact: true })).toBeVisible()
  await expect(drawer.getByRole('button', { name: action })).toHaveCount(0)
  await audit(
    page,
    id,
    operation,
    disabling ? 'workload_identity.disable' : 'workload_identity.revoke',
  )
}

test('real platform workload identity status requires TOTP and records audit', async ({
  browser,
  baseURL,
}) => {
  test.skip(
    process.env.KEYLO_E2E_PLATFORM_WORKLOAD_IDENTITY_STATUS !== '1',
    '需要隔离库的绑定状态测试入口',
  )
  test.setTimeout(300_000)
  const disable = required('KEYLO_E2E_WORKLOAD_IDENTITY_DISABLE_TARGET')
  const revoke = required('KEYLO_E2E_WORKLOAD_IDENTITY_REVOKE_TARGET')
  expect(disable !== revoke).toBe(true)
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'platform')
    await businessStep(page, '停用合成工作负载绑定并核对回执', () =>
      change(page, disable, 'disabled'),
    )
    await businessStep(page, '撤销合成工作负载绑定并核对回执', () =>
      change(page, revoke, 'revoked'),
    )
  })
})
