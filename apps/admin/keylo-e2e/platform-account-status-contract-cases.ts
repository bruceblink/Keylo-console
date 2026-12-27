import { expect, type Page } from '@playwright/test'

import { failure } from './contract-server'
import { test } from './org-contract-cases'
import { etag, nextEtag, type OrgContractServer } from './org-contract-server'
import { orgLogin } from './org-contract-ui'
import { accountButton, installAccounts } from './platform-accounts-contract-cases'

const path = '/platform/accounts'
const target = 'user-3'
const statusPath = `${path}/${target}/status`

function installStatus(api: OrgContractServer) {
  installAccounts(api)
  api.platformPermissions.push('platform.accounts.write')
  let version = etag
  let status = 'active'
  let error: { status: number; code: string } | undefined
  api.override('GET', `${path}/${target}`, () => ({
    status: 200,
    headers: { ETag: version },
    json: { id: target, name: 'Account 3', user_class: 'internal_employee', status },
  }))
  api.override('PUT', statusPath, (request) => {
    const headers = request.headers()
    const body = request.postDataJSON() as { status: string }
    api.writes.push({
      path: `/api/v1${statusPath}`,
      key: headers['idempotency-key'],
      match: headers['if-match'],
      proof: headers['x-step-up-proof'],
      body,
    })
    if (!headers['idempotency-key'] || headers['if-match'] !== version) {
      return failure(400, 'validation_failed')
    }
    if (error) {
      if (error.status === 412) {
        version = nextEtag
      }
      return failure(error.status, error.code)
    }
    status = body.status
    version = version === nextEtag ? `"${'c'.repeat(64)}"` : nextEtag
    return {
      status: 200,
      headers: { ETag: version },
      json: { id: target, name: 'Account 3', user_class: 'internal_employee', status },
    }
  })
  return {
    fail: (value?: typeof error) => {
      error = value
    },
  }
}

async function openTarget(page: Page) {
  await page.goto(path)
  await accountButton(page, 'Account 3').click()
  const drawer = page.getByRole('dialog', { name: '账号详情' })
  await expect(drawer.getByText(target, { exact: true })).toBeVisible()
  return drawer
}

test('platform account status requires write permission and confirmation for each target', async ({
  page,
  orgApi,
}) => {
  installStatus(orgApi)
  orgApi.platformPermissions = ['platform.accounts.read']
  await orgLogin(page)
  const drawer = await openTarget(page)
  await expect(drawer.getByRole('button', { name: '停用账号' })).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(0)
})

test('platform account status cancellation and target change never submit', async ({
  page,
  orgApi,
}) => {
  installStatus(orgApi)
  await orgLogin(page)
  const drawer = await openTarget(page)
  await drawer.getByRole('button', { name: '停用账号' }).click()
  await expect(drawer.getByRole('button', { name: '确认停用' })).toBeVisible()
  await drawer.getByRole('button', { name: '取消' }).click()
  await drawer.getByRole('button', { name: '停用账号' }).click()
  await page.keyboard.press('Escape')
  await accountButton(page, 'Account 1').click()
  await expect(drawer.getByText('user-1', { exact: true })).toBeVisible()
  await expect(drawer.getByRole('button', { name: '确认停用' })).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(0)
})

test('platform account status conflict refreshes before another confirmation', async ({
  page,
  orgApi,
}) => {
  const state = installStatus(orgApi)
  state.fail({ status: 412, code: 'version_conflict' })
  await orgLogin(page)
  const drawer = await openTarget(page)
  await drawer.getByRole('button', { name: '停用账号' }).click()
  await drawer.getByRole('button', { name: '确认停用' }).click()
  await expect(drawer.getByRole('button', { name: '确认停用' })).toHaveCount(0)
  await expect(drawer.getByRole('button', { name: '停用账号' })).toBeVisible()
  expect(orgApi.writes).toHaveLength(1)
  expect(orgApi.writes[0]?.match).toBe(etag)
  state.fail()
  await drawer.getByRole('button', { name: '停用账号' }).click()
  await drawer.getByRole('button', { name: '确认停用' }).click()
  await expect(drawer.getByRole('button', { name: '启用账号' })).toBeVisible()
  expect(orgApi.writes).toHaveLength(2)
  expect(orgApi.writes[1]?.match).toBe(nextEtag)
  expect(orgApi.writes[1]?.key).not.toBe(orgApi.writes[0]?.key)
  expect(orgApi.reads.filter((read) => read.startsWith('/operations/'))).toHaveLength(0)
})

test('platform account status reports the last administrator and checks unknown receipts only', async ({
  page,
  orgApi,
}) => {
  const state = installStatus(orgApi)
  state.fail({ status: 409, code: 'last_admin' })
  await orgLogin(page)
  const drawer = await openTarget(page)
  await drawer.getByRole('button', { name: '停用账号' }).click()
  await drawer.getByRole('button', { name: '确认停用' }).click()
  await expect(
    drawer.getByText('必须保留至少一名可登录的组织管理员。', { exact: true }),
  ).toBeVisible()
  state.fail({ status: 503, code: 'unavailable' })
  orgApi.receiptStatus = 'unavailable'
  await drawer.getByRole('button', { name: '停用账号' }).click()
  await drawer.getByRole('button', { name: '确认停用' }).click()
  const query = drawer.getByRole('button', { name: '查询结果' })
  await expect(query).toBeVisible()
  await expect(query).toBeEnabled()
  expect(orgApi.writes).toHaveLength(2)
  const key = orgApi.writes[1]?.key
  expect(key).toBeTruthy()
  orgApi.receiptStatus = 'completed'
  await query.click()
  await expect
    .poll(() => orgApi.reads.filter((read) => read.startsWith('/operations/')).length)
    .toBeGreaterThan(0)
  expect(
    orgApi.reads
      .filter((read) => read.startsWith('/operations/'))
      .every((read) => read === `/operations/${key}`),
  ).toBe(true)
  expect(orgApi.writes).toHaveLength(2)
})
