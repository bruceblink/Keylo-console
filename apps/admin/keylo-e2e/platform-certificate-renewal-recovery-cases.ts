import { expect, type Page } from '@playwright/test'

import { failure } from './contract-server'
import { test } from './org-contract-cases'
import { etag, nextEtag, type OrgContractServer } from './org-contract-server'
import { orgLogin } from './org-contract-ui'

const path = '/platform/certificates'
const endpoint = `${path}/cert-1/renewal-recovery`
const read = 'platform.private_ca.certificates.read'
const write = 'platform.private_ca.certificates.write'

function install(api: OrgContractServer, severity: 'expiring' | 'expired' = 'expiring') {
  api.modules = ['organization-management', 'resources']
  api.platformPermissions = [read, write]
  let version = etag
  let status: 'queued' | 'failed' | null = severity === 'expired' ? 'failed' : null
  let recoveryReads = 0
  let error: { status: number; code: string } | undefined
  api.override('GET', path, () => ({
    status: 200,
    json: { items: [], pagination: { page: 1, page_size: 20, total: 0, total_pages: 0 } },
  }))
  api.override('GET', '/platform/certificate-renewal-alerts', () => ({
    status: 200,
    json: {
      items: [
        {
          certificate_id: 'cert-1',
          subject: 'Example',
          trust_domain: 'example.test',
          not_after: severity === 'expired' ? '2026-12-29T00:00:00Z' : '2027-01-05T00:00:00Z',
          severity,
          renewal_status: 'failed',
          recovery_status: status,
        },
      ],
      pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 },
    },
  }))
  api.override('GET', endpoint, () => {
    recoveryReads += 1
    return severity === 'expired' || status === 'queued'
      ? failure(409, 'invalid_transition')
      : { status: 200, headers: { ETag: version }, json: { certificate_id: 'cert-1' } }
  })
  api.override('POST', endpoint, (request) => {
    const headers = request.headers()
    const body: unknown = request.postDataJSON()
    api.writes.push({
      path: `/api/v1${endpoint}`,
      key: headers['idempotency-key'],
      match: headers['if-match'],
      proof: headers['x-step-up-proof'],
      body,
    })
    if (!api.platformPermissions.includes(read) || !api.platformPermissions.includes(write)) {
      return failure(403, 'permission_denied')
    }
    if (
      !headers['idempotency-key'] ||
      headers['if-match'] !== version ||
      JSON.stringify(body) !== '{}'
    ) {
      return failure(400, 'validation_failed')
    }
    if (severity === 'expired') {
      return failure(409, 'invalid_transition')
    }
    if (api.stepUp && !headers['x-step-up-proof']) {
      return failure(428, 'step_up_required', { verification_id: 'verify-org' })
    }
    if (api.stepUp && headers['x-step-up-proof'] !== 'org-proof') {
      return failure(403, 'permission_denied')
    }
    if (error) {
      version = nextEtag
      if (error.code === 'invalid_transition') {
        status = 'queued'
      }
      return failure(error.status, error.code)
    }
    status = 'queued'
    return { status: 202, json: { certificate_id: 'cert-1', status } }
  })
  return {
    recoveryReads: () => recoveryReads,
    fail: (value?: typeof error) => {
      error = value
    },
  }
}

test('expired certificates retain renewal history without a recovery action', async ({
  page,
  orgApi,
}) => {
  const state = install(orgApi, 'expired')
  await alerts(page)
  const row = page.getByRole('row').filter({ hasText: 'Example' })
  await expect(row.getByText('已过期')).toBeVisible()
  await expect(row.getByText('失败')).toHaveCount(2)
  await expect(row.getByRole('button', { name: /恢复证书/ })).toHaveCount(0)
  expect(state.recoveryReads()).toBe(0)
  expect(orgApi.writes).toHaveLength(0)
})

async function alerts(page: Page) {
  await orgLogin(page)
  await page.goto(path)
  await page.getByRole('radio', { name: '续期告警' }).click()
  await expect(page.getByText('Example', { exact: true })).toBeVisible()
}

async function open(page: Page) {
  await page.getByRole('button', { name: '恢复证书 cert-1 的续期' }).press('Enter')
  const drawer = page.getByRole('dialog', { name: '恢复续期' })
  await drawer.getByRole('button', { name: '恢复续期' }).click()
  return drawer
}

test('renewal recovery confirms and verifies on narrow screens', async ({ page, orgApi }) => {
  install(orgApi)
  orgApi.stepUp = true
  await alerts(page)
  await page.setViewportSize({ width: 320, height: 800 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  const drawer = await open(page)
  await expect(drawer.getByText(/查询原签发请求/)).toBeVisible()
  await expect(drawer.getByRole('button', { name: '取消' })).toBeFocused()
  await drawer.getByRole('button', { name: '取消' }).click()
  expect(orgApi.writes).toHaveLength(0)
  await drawer.getByRole('button', { name: '恢复续期' }).click()
  await drawer.getByRole('button', { name: '确认恢复' }).click()
  const verification = page.getByRole('dialog', { name: '确认敏感操作' })
  await verification.getByLabel('验证码').fill('123456')
  await verification.getByRole('button', { name: '完成验证' }).click()
  await expect.poll(() => orgApi.writes.length).toBe(2)
  await expect(drawer).toHaveCount(0)
  await expect(page.getByRole('button', { name: '恢复证书 cert-1 的续期' })).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(2)
  expect(orgApi.writes[0]).toMatchObject({ match: etag, body: {} })
  expect(orgApi.writes[1]).toEqual({ ...orgApi.writes[0], proof: 'org-proof' })
})

test('renewal recovery conflicts refresh without resubmitting', async ({ page, orgApi }) => {
  const state = install(orgApi)
  state.fail({ status: 409, code: 'invalid_transition' })
  await alerts(page)
  const drawer = await open(page)
  await drawer.getByRole('button', { name: '确认恢复' }).click()
  await expect(drawer.getByText('此证书当前无法恢复续期。请刷新告警列表。')).toBeVisible()
  await expect(page.getByRole('button', { name: '恢复证书 cert-1 的续期' })).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(1)
})

test('renewal recovery preserves read-only alerts after permission loss', async ({
  page,
  orgApi,
}) => {
  install(orgApi)
  orgApi.platformPermissions = [read]
  await alerts(page)
  await expect(page.getByRole('button', { name: '恢复证书 cert-1 的续期' })).toHaveCount(0)
  orgApi.platformPermissions = [read, write]
  await page.getByRole('button', { name: '刷新数据' }).click()
  const entry = page.getByRole('button', { name: '恢复证书 cert-1 的续期' })
  // 会话权限由会话刷新更新，单独刷新列表不会授予权限。
  await expect(entry).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(0)
})
