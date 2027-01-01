import { expect, type Page, type Request } from '@playwright/test'

import { failure } from './contract-server'
import { test } from './org-contract-cases'
import { etag, nextEtag, type OrgContractServer } from './org-contract-server'
import { orgLogin } from './org-contract-ui'

const path = '/platform/identity-sources'
const input = {
  name: 'staff-login',
  display_name: '员工登录',
  issuer: 'https://issuer.example',
  client_id: 'keylo',
  client_secret: 'e2e-test-secret',
  redirect_uri: 'https://keylo.example/v1/upstream/oidc/callback',
}
const source = {
  id: 'source-1',
  name: input.name,
  display_name: input.display_name,
  source_type: 'oidc_upstream',
  active: false,
  connection: {
    issuer: input.issuer,
    client_id: input.client_id,
    redirect_uri: input.redirect_uri,
    credential_configured: true,
  },
}

function install(api: OrgContractServer) {
  api.modules = ['organization-management', 'resources']
  api.platformPermissions = ['platform.identity_sources.read', 'platform.identity_sources.write']
  let current: typeof source | undefined
  let version = etag
  let error: { status: number; code: string } | undefined
  api.override('GET', path, () => ({
    status: 200,
    json: {
      items: current
        ? [
            {
              id: current.id,
              name: current.name,
              display_name: current.display_name,
              source_type: current.source_type,
              active: current.active,
            },
          ]
        : [],
      pagination: { page: 1, page_size: 20, total: current ? 1 : 0, total_pages: current ? 1 : 0 },
    },
  }))
  api.override('GET', `${path}/${source.id}`, () =>
    current
      ? { status: 200, headers: { ETag: version }, json: current }
      : failure(404, 'not_found'),
  )
  function write(method: 'POST' | 'PUT') {
    return (request: Request) => {
      const headers = request.headers()
      const body = request.postDataJSON() as Record<string, unknown>
      // 测试记录只保存密钥是否存在，避免将密钥写入操作记录。
      const { client_secret: secret, ...publicBody } = body
      api.writes.push({
        path: `/api/v1${path}${method === 'PUT' ? '/' + source.id : ''}`,
        key: headers['idempotency-key'],
        match: headers['if-match'],
        proof: headers['x-step-up-proof'],
        body: { ...publicBody, has_secret: Boolean(secret) },
      })
      if (
        !headers['idempotency-key'] ||
        (method === 'POST' ? Boolean(headers['if-match']) : headers['if-match'] !== version)
      ) {
        return failure(400, 'validation_failed')
      }
      if (api.stepUp && !headers['x-step-up-proof']) {
        return failure(428, 'step_up_required', { verification_id: 'verify-org' })
      }
      if (error) {
        return failure(error.status, error.code)
      }
      if (api.stepUp && headers['x-step-up-proof'] !== 'org-proof') {
        return failure(403, 'permission_denied')
      }
      if (method === 'POST') {
        if (JSON.stringify(body) !== JSON.stringify(input)) {
          return failure(400, 'validation_failed')
        }
        current = source
      } else if (current && typeof body.display_name === 'string') {
        current = { ...current, display_name: body.display_name }
        version = version === etag ? nextEtag : `"${'c'.repeat(64)}"`
      } else {
        return failure(404, 'not_found')
      }
      return { status: method === 'POST' ? 201 : 200, headers: { ETag: version }, json: current }
    }
  }
  api.override('POST', path, write('POST'))
  api.override('PUT', `${path}/${source.id}`, write('PUT'))
  return {
    fail: (next?: typeof error) => {
      error = next
    },
    complete: () => {
      current = source
    },
  }
}

async function fill(page: Page) {
  const dialog = page.getByRole('dialog', { name: '创建身份源' })
  await dialog.getByLabel('名称', { exact: true }).fill(input.name)
  await dialog.getByLabel('显示名称').fill(input.display_name)
  await dialog.getByLabel('发行者地址').fill(input.issuer)
  await dialog.getByLabel('客户端 ID').fill(input.client_id)
  const callback = dialog.getByLabel('回调地址', { exact: true })
  if (await callback.isEditable()) {
    await callback.fill(input.redirect_uri)
  } else {
    await expect(callback).toHaveValue(input.redirect_uri)
  }
  await dialog.getByLabel('客户端密钥').fill(input.client_secret)
  return dialog
}

async function verify(page: Page) {
  const dialog = page.getByRole('dialog', { name: '确认敏感操作' })
  await dialog.getByLabel('验证码').fill('123456')
  await dialog.getByRole('button', { name: '完成验证' }).click()
}

test('platform identity source creates and edits with TOTP, hides secrets, and fits narrow screens', async ({
  page,
  orgApi,
}) => {
  install(orgApi)
  orgApi.publicUrl = 'https://keylo.example'
  orgApi.stepUp = true
  await orgLogin(page)
  await page.goto(path)
  await page.setViewportSize({ width: 320, height: 800 })
  await page.getByRole('button', { name: '创建身份源' }).press('Enter')
  const dialog = await fill(page)
  await dialog.getByRole('button', { name: '创建身份源' }).click()
  await expect(dialog.getByText('本次操作包含客户端密钥。')).toBeVisible()
  await expect(dialog.getByText(input.client_secret)).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await dialog.getByRole('button', { name: '确认' }).click()
  await verify(page)
  const drawer = page.getByRole('dialog', { name: '身份源详情' })
  await expect(drawer.getByText(input.issuer)).toBeVisible()
  await expect(drawer.getByText(input.client_secret)).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(2)
  expect(orgApi.writes[1]).toEqual({ ...orgApi.writes[0], proof: 'org-proof' })
  await drawer.getByRole('button', { name: '编辑身份源' }).click()
  const edit = page.getByRole('dialog', { name: '编辑身份源' })
  await edit.getByLabel('显示名称').fill('员工登录二')
  await edit.getByRole('button', { name: '编辑身份源' }).click()
  await edit.getByRole('button', { name: '确认' }).click()
  await verify(page)
  await expect(drawer.getByText('员工登录二')).toBeVisible()
  expect(orgApi.writes[2]?.body).toEqual({ display_name: '员工登录二', has_secret: false })
  expect(orgApi.writes[2]?.match).toBe(etag)
  await drawer.getByRole('button', { name: '编辑身份源' }).click()
  await edit.getByRole('checkbox', { name: '同时轮换客户端密钥' }).check()
  const rotated = 'rotated-test-secret'
  await edit.getByLabel('客户端密钥', { exact: true }).fill(rotated)
  await edit.getByRole('button', { name: '编辑身份源' }).click()
  await expect(edit.getByText(rotated)).toHaveCount(0)
  await expect(edit.getByText('本次操作包含客户端密钥。')).toBeVisible()
  await edit.getByRole('button', { name: '确认' }).click()
  await verify(page)
  await expect(drawer.getByText('员工登录二')).toBeVisible()
  expect(orgApi.writes[4]?.body).toEqual({ display_name: '员工登录二', has_secret: true })
  expect(JSON.stringify(orgApi.writes)).not.toContain(rotated)
  expect(JSON.stringify(orgApi.writes)).not.toContain(input.client_secret)
})

test('platform identity source reports missing keyring and recovers unknown operations without resubmission', async ({
  page,
  orgApi,
}) => {
  const state = install(orgApi)
  state.fail({ status: 503, code: 'credential_keyring_required' })
  await orgLogin(page)
  await page.goto(path)
  await page.getByRole('button', { name: '创建身份源' }).click()
  const dialog = await fill(page)
  await dialog.getByRole('button', { name: '创建身份源' }).click()
  // 配置错误在写入前返回，应直接显示处理提示。
  await dialog.getByRole('button', { name: '确认' }).click()
  await expect(dialog.getByText(/服务端未配置凭据密钥环/)).toBeVisible()
  await dialog.getByRole('button', { name: '上一步' }).click()
  state.fail({ status: 503, code: 'unavailable' })
  orgApi.receiptStatus = 'unavailable'
  await dialog.getByRole('button', { name: '创建身份源' }).click()
  await dialog.getByRole('button', { name: '确认' }).click()
  const query = dialog.getByRole('button', { name: '查询结果' })
  await expect(query).toBeEnabled()
  const count = orgApi.writes.length
  const operation = orgApi.writes.at(-1)?.key
  expect(operation).toBeTruthy()
  state.complete()
  orgApi.override('GET', `/operations/${operation}`, () => ({
    status: 200,
    json: {
      operation_id: operation,
      status: 'completed',
      resource_id: source.id,
      audit_event_id: 'event-1',
    },
  }))
  await query.click()
  await expect(page.getByRole('dialog', { name: '身份源详情' })).toBeVisible()
  expect(orgApi.writes).toHaveLength(count)
})
