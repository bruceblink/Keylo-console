import { expect, type Page } from '@playwright/test'

import { failure } from './contract-server'
import { test } from './org-contract-cases'
import { etag, nextEtag, type OrgContractServer } from './org-contract-server'
import { orgLogin } from './org-contract-ui'

const path = '/platform/certificate-profiles'
const target = 'profile-draft'
const profile = {
  id: target,
  name: 'Example',
  trust_domain_id: 'domain-1',
  trust_domain: 'example.test',
  version: '9007199254740993',
  profile_type: 'server',
  status: 'draft',
  activation_available: true,
}

function install(api: OrgContractServer, available = true) {
  api.modules = ['organization-management', 'resources']
  api.platformPermissions = [
    'platform.private_ca.profiles.read',
    'platform.private_ca.profiles.write',
  ]
  let current = { ...profile, activation_available: available }
  let version = etag
  let error: { status: number; code: string } | undefined
  api.override('GET', path, () => {
    const { activation_available: _available, ...item } = current
    return {
      status: 200,
      json: { items: [item], pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 } },
    }
  })
  api.override('GET', `${path}/${target}`, () => ({
    status: 200,
    headers: { ETag: version },
    json: current,
  }))
  api.override('PUT', `${path}/${target}/status`, (request) => {
    const headers = request.headers()
    const body = request.postDataJSON() as { status: string }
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
      body.status !== 'active' ||
      Object.keys(body).length !== 1
    ) {
      return failure(400, 'validation_failed')
    }
    if (api.stepUp && !headers['x-step-up-proof']) {
      return failure(428, 'step_up_required', { verification_id: 'verify-org' })
    }
    if (error) {
      if (error.status === 412 || error.code === 'invalid_transition') {
        version = nextEtag
        current = { ...current, activation_available: false }
      }
      return failure(error.status, error.code)
    }
    if (
      !current.activation_available ||
      (api.stepUp && headers['x-step-up-proof'] !== 'org-proof')
    ) {
      return failure(403, 'permission_denied')
    }
    current = { ...current, status: 'active', activation_available: false }
    version = nextEtag
    return { status: 200, headers: { ETag: version }, json: current }
  })
  return {
    fail: (value: typeof error) => {
      error = value
    },
  }
}

async function open(page: Page) {
  await orgLogin(page)
  await page.goto('/platform/certificates/profiles')
  await page.getByRole('button', { name: `查看证书签发策略详情 ${target}` }).press('Enter')
  const drawer = page.getByRole('dialog', { name: '证书签发策略详情' })
  await expect(drawer.getByText('9007199254740993', { exact: true })).toBeVisible()
  return drawer
}

test('platform certificate profile activation requires read and write permissions', async ({
  page,
  orgApi,
}) => {
  install(orgApi)
  orgApi.platformPermissions = ['platform.private_ca.profiles.read']
  await orgLogin(page)
  await page.goto('/platform/certificates/profiles')
  await page.getByRole('button', { name: `查看证书签发策略详情 ${target}` }).click()
  const drawer = page.getByRole('dialog', { name: '证书签发策略详情' })
  await expect(drawer.getByText('Example', { exact: true })).toBeVisible()
  await expect(drawer.getByRole('button', { name: '激活策略' })).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(0)
})

test('platform certificate profile activation confirms and verifies the original request', async ({
  page,
  orgApi,
}) => {
  install(orgApi)
  orgApi.stepUp = true
  const drawer = await open(page)
  await page.setViewportSize({ width: 320, height: 800 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await drawer.getByRole('button', { name: '激活策略' }).click()
  await expect(
    drawer.getByText(
      '确认激活信任域 example.test 中的证书签发策略 Example，版本 9007199254740993？',
    ),
  ).toBeVisible()
  await expect(drawer.getByText(/激活后无法恢复为草稿/)).toBeVisible()
  await expect(drawer.getByRole('button', { name: '取消' })).toBeFocused()
  await drawer.getByRole('button', { name: '取消' }).click()
  expect(orgApi.writes).toHaveLength(0)
  await drawer.getByRole('button', { name: '激活策略' }).click()
  await drawer.getByRole('button', { name: '确认激活' }).click()
  const verification = page.getByRole('dialog', { name: '确认敏感操作' })
  await verification.getByLabel('验证码').fill('123456')
  await verification.getByRole('button', { name: '完成验证' }).click()
  await expect(drawer.getByText('已启用', { exact: true })).toBeVisible()
  await expect(drawer.getByRole('button', { name: '激活策略' })).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(2)
  expect(orgApi.writes[0]?.body).toEqual({ status: 'active' })
  expect(orgApi.writes[1]).toEqual({ ...orgApi.writes[0], proof: 'org-proof' })
})

test('platform certificate profile activation handles unavailable parent and stale versions', async ({
  page,
  orgApi,
}) => {
  const state = install(orgApi)
  state.fail({ status: 412, code: 'version_conflict' })
  const drawer = await open(page)
  await drawer.getByRole('button', { name: '激活策略' }).click()
  await drawer.getByRole('button', { name: '确认激活' }).click()
  await expect(drawer.getByText(/父信任域未启用/)).toBeVisible()
  await expect(drawer.getByRole('button', { name: '激活策略' })).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(1)
})

test('platform certificate profile activation recovers the original receipt after verification', async ({
  page,
  orgApi,
}) => {
  const state = install(orgApi)
  orgApi.stepUp = true
  orgApi.receiptStatus = 'unavailable'
  state.fail({ status: 503, code: 'unavailable' })
  const drawer = await open(page)
  await drawer.getByRole('button', { name: '激活策略' }).click()
  await drawer.getByRole('button', { name: '确认激活' }).click()
  const verification = page.getByRole('dialog', { name: '确认敏感操作' })
  await verification.getByLabel('验证码').fill('123456')
  await verification.getByRole('button', { name: '完成验证' }).click()
  const query = drawer.getByRole('button', { name: '查询结果' })
  await expect(query).toBeEnabled()
  expect(orgApi.writes).toHaveLength(2)
  expect(orgApi.writes[1]).toEqual({ ...orgApi.writes[0], proof: 'org-proof' })
  const key = orgApi.writes[0]?.key
  orgApi.receiptStatus = 'completed'
  await query.click()
  await expect
    .poll(() => orgApi.reads.filter((read) => read === `/operations/${key}`).length)
    .toBeGreaterThan(0)
  expect(orgApi.writes).toHaveLength(2)
})

test('platform certificate profile activation clears confirmation after permission is revoked', async ({
  page,
  orgApi,
}) => {
  const state = install(orgApi)
  const drawer = await open(page)
  await drawer.getByRole('button', { name: '激活策略' }).click()
  orgApi.platformPermissions = ['platform.private_ca.profiles.read']
  state.fail({ status: 403, code: 'permission_denied' })
  await drawer.getByRole('button', { name: '确认激活' }).click()
  await expect(page.getByRole('button', { name: `查看证书签发策略详情 ${target}` })).toBeVisible()
  await expect(drawer).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(1)
})

test('platform certificate profile activation explains a disabled parent', async ({
  page,
  orgApi,
}) => {
  install(orgApi, false)
  const drawer = await open(page)
  await expect(drawer.getByText(/父信任域未启用/)).toBeVisible()
  await expect(drawer.getByRole('button', { name: '激活策略' })).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(0)
})

test('platform certificate profile activation supports English, dark mode and keyboard', async ({
  page,
  orgApi,
}) => {
  install(orgApi)
  await orgLogin(page)
  await page.goto('/platform/certificates/profiles')
  await page.setViewportSize({ width: 320, height: 800 })
  await page.getByRole('button', { name: '切换到深色模式' }).click()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.getByRole('button', { name: '切换语言' }).click()
  await page.getByRole('menuitem', { name: 'English' }).click()
  const trigger = page.getByRole('button', {
    name: `View certificate profile details for ${target}`,
  })
  await trigger.press('Enter')
  const drawer = page.getByRole('dialog', { name: 'Certificate profile details' })
  await drawer.getByRole('button', { name: 'Activate profile' }).click()
  await expect(drawer.getByText(/cannot be reverted to draft/)).toBeVisible()
  await drawer.getByRole('button', { name: 'Cancel' }).click()
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect(orgApi.writes).toHaveLength(0)
})

test('platform certificate profile confirmation identifies the exact domain and version', async ({
  page,
  orgApi,
}) => {
  install(orgApi)
  const { activation_available: _available, ...item } = profile
  orgApi.override('GET', path, () => ({
    status: 200,
    json: {
      items: [
        item,
        {
          ...item,
          id: 'other-profile',
          trust_domain_id: 'other-domain',
          trust_domain: 'other.test',
          version: '9007199254740994',
        },
      ],
      pagination: { page: 1, page_size: 20, total: 2, total_pages: 1 },
    },
  }))
  const drawer = await open(page)
  await drawer.getByRole('button', { name: '激活策略' }).click()
  await expect(
    drawer.getByText(
      '确认激活信任域 example.test 中的证书签发策略 Example，版本 9007199254740993？',
    ),
  ).toBeVisible()
  await expect(drawer.getByText(/other\.test|9007199254740994/)).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(0)
})

test('platform certificate profile activation refreshes an invalid transition', async ({
  page,
  orgApi,
}) => {
  const state = install(orgApi)
  state.fail({ status: 409, code: 'invalid_transition' })
  const drawer = await open(page)
  await drawer.getByRole('button', { name: '激活策略' }).click()
  await drawer.getByRole('button', { name: '确认激活' }).click()
  await expect(drawer.getByText(/父信任域未启用/)).toBeVisible()
  await expect(drawer.getByRole('button', { name: '确认激活' })).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(1)
})
