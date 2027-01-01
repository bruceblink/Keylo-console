import { expect, type Page } from '@playwright/test'

import { failure } from './contract-server'
import { test } from './org-contract-cases'
import { etag, nextEtag, type OrgContractServer } from './org-contract-server'
import { orgLogin } from './org-contract-ui'

const path = '/platform/identity-sources'
const target = 'source-1'
const source = {
  id: target,
  name: 'Upstream',
  display_name: 'Upstream OIDC',
  source_type: 'oidc_upstream',
  active: true,
}

function installSource(api: OrgContractServer) {
  api.modules = ['organization-management', 'resources']
  api.platformPermissions = ['platform.identity_sources.read', 'platform.identity_sources.write']
  let current = source
  let version = etag
  let error: { status: number; code: string } | undefined
  api.override('GET', path, () => ({
    status: 200,
    json: { items: [current], pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 } },
  }))
  api.override('GET', `${path}/${target}`, () => ({
    status: 200,
    headers: { ETag: version },
    json: {
      ...current,
      connection: {
        issuer: 'https://issuer.example',
        client_id: 'keylo',
        redirect_uri: 'https://keylo.example/v1/upstream/oidc/callback',
        credential_configured: true,
      },
    },
  }))
  api.override('PUT', `${path}/${target}/status`, (request) => {
    const headers = request.headers()
    const body = request.postDataJSON() as { active: boolean }
    api.writes.push({
      path: `/api/v1${path}/${target}/status`,
      key: headers['idempotency-key'],
      match: headers['if-match'],
      proof: headers['x-step-up-proof'],
      body,
    })
    if (
      !headers['idempotency-key'] ||
      headers['if-match'] !== version ||
      Object.keys(body).length !== 1
    ) {
      return failure(400, 'validation_failed')
    }
    if (error) {
      if (error.status === 412) {
        version = nextEtag
      }
      return failure(error.status, error.code)
    }
    if (api.stepUp && !headers['x-step-up-proof']) {
      return failure(428, 'step_up_required', { verification_id: 'verify-org' })
    }
    if (api.stepUp && headers['x-step-up-proof'] !== 'org-proof') {
      return failure(403, 'permission_denied')
    }
    current = { ...current, active: body.active }
    version = version === nextEtag ? `"${'c'.repeat(64)}"` : nextEtag
    return { status: 200, headers: { ETag: version }, json: current }
  })
  return {
    fail: (value?: typeof error) => {
      error = value
    },
  }
}

async function openSource(page: Page) {
  await orgLogin(page)
  await page.goto(path)
  await page.getByRole('button', { name: '查看身份源详情 Upstream' }).press('Enter')
  const drawer = page.getByRole('dialog', { name: '身份源详情' })
  await expect(drawer.getByText(target, { exact: true })).toBeVisible()
  return drawer
}

test('platform identity source status confirms effects and requires both permissions', async ({
  page,
  orgApi,
}) => {
  installSource(orgApi)
  orgApi.platformPermissions = ['platform.identity_sources.read']
  await orgLogin(page)
  await page.goto(path)
  await expect(page.getByRole('cell', { name: 'Upstream', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /查看身份源详情/ })).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(0)
})

test('platform identity source status verifies, cancels and enables with new versions', async ({
  page,
  orgApi,
}) => {
  installSource(orgApi)
  orgApi.stepUp = true
  const drawer = await openSource(page)
  await page.setViewportSize({ width: 320, height: 800 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await drawer.getByRole('button', { name: '停用身份源' }).click()
  await expect(drawer.getByText(/停用上游 OIDC 身份源会撤销/)).toBeVisible()
  await expect(drawer.getByRole('button', { name: '取消' })).toBeFocused()
  await drawer.getByRole('button', { name: '取消' }).click()
  await expect(drawer.getByRole('button', { name: '停用身份源' })).toBeFocused()
  expect(orgApi.writes).toHaveLength(0)
  await drawer.getByRole('button', { name: '停用身份源' }).click()
  await drawer.getByRole('button', { name: '确认停用' }).click()
  const verification = page.getByRole('dialog', { name: '确认敏感操作' })
  await verification.getByLabel('验证码').fill('123456')
  await verification.getByRole('button', { name: '完成验证' }).click()
  await expect(drawer.getByRole('button', { name: '启用身份源' })).toBeVisible()
  expect(orgApi.writes).toHaveLength(2)
  expect(orgApi.writes[1]).toEqual({ ...orgApi.writes[0], proof: 'org-proof' })
  await drawer.getByRole('button', { name: '启用身份源' }).click()
  await drawer.getByRole('button', { name: '确认启用' }).click()
  await verification.getByLabel('验证码').fill('123456')
  await verification.getByRole('button', { name: '完成验证' }).click()
  await expect(drawer.getByRole('button', { name: '停用身份源' })).toBeVisible()
  expect(orgApi.writes).toHaveLength(4)
  expect(orgApi.writes[2]?.match).toBe(nextEtag)
  expect(orgApi.writes[2]?.key).not.toBe(orgApi.writes[0]?.key)
  expect(orgApi.writes[3]).toEqual({ ...orgApi.writes[2], proof: 'org-proof' })
})

test('platform identity source conflicts refresh and unknown results only query the original receipt', async ({
  page,
  orgApi,
}) => {
  const state = installSource(orgApi)
  state.fail({ status: 412, code: 'version_conflict' })
  const drawer = await openSource(page)
  await drawer.getByRole('button', { name: '停用身份源' }).click()
  await drawer.getByRole('button', { name: '确认停用' }).click()
  await expect(drawer.getByText('记录已变化。请核对最新内容后重新确认。')).toBeVisible()
  await expect(drawer.getByRole('button', { name: '确认停用' })).toHaveCount(0)
  state.fail({ status: 503, code: 'unavailable' })
  orgApi.receiptStatus = 'unavailable'
  await drawer.getByRole('button', { name: '停用身份源' }).click()
  await drawer.getByRole('button', { name: '确认停用' }).click()
  const query = drawer.getByRole('button', { name: '查询结果' })
  await expect(query).toBeVisible()
  await expect(query).toBeEnabled()
  const key = orgApi.writes[1]?.key
  expect(orgApi.writes[1]?.match).toBe(nextEtag)
  orgApi.receiptStatus = 'completed'
  await query.click()
  await expect
    .poll(() => orgApi.reads.filter((read) => read === `/operations/${key}`).length)
    .toBeGreaterThan(0)
  expect(orgApi.writes).toHaveLength(2)
})

test('platform identity source missing TOTP preserves read access', async ({ page, orgApi }) => {
  const state = installSource(orgApi)
  state.fail({ status: 403, code: 'permission_denied' })
  const drawer = await openSource(page)
  await drawer.getByRole('button', { name: '停用身份源' }).click()
  await drawer.getByRole('button', { name: '确认停用' }).click()
  await expect(drawer.getByRole('alert')).toBeVisible()
  await expect(drawer.getByText(target, { exact: true })).toBeVisible()
  await expect(drawer.getByRole('button', { name: '停用身份源' })).toBeVisible()
  expect(orgApi.writes).toHaveLength(1)
})

test('platform identity source write permission revocation clears confirmation', async ({
  page,
  orgApi,
}) => {
  const state = installSource(orgApi)
  const drawer = await openSource(page)
  await drawer.getByRole('button', { name: '停用身份源' }).click()
  orgApi.platformPermissions = ['platform.identity_sources.read']
  state.fail({ status: 403, code: 'permission_denied' })
  await drawer.getByRole('button', { name: '确认停用' }).click()
  await expect(page.getByRole('cell', { name: 'Upstream', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /查看身份源详情/ })).toHaveCount(0)
  await expect(drawer).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(1)
})
