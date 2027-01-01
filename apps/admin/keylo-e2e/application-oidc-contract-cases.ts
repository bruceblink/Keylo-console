import { expect } from '@playwright/test'

import { failure } from './contract-server'
import { test } from './org-contract-cases'
import type { OrgContractServer } from './org-contract-server'
import { orgLogin } from './org-contract-ui'

for (const oidcWrite of [false, true]) {
  test(`应用摘要刷新使用目录权限，OIDC 写权限 ${oidcWrite}`, async ({ page, orgApi }) => {
    orgApi.modules.push('resources')
    orgApi.permissions = [
      'organization.applications.read',
      'organization.oidc_clients.read',
      ...(oidcWrite ? ['organization.oidc_clients.write'] : []),
    ]
    const path = '/organizations/org-first/applications'
    let app = { id: 'app-1', name: 'Portal', slug: 'portal', kind: 'web', status: 'active' }
    orgApi.override('GET', path, () => ({
      status: 200,
      json: { items: [app], pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 } },
    }))
    orgApi.override('GET', `${path}/app-1`, () => failure(403, 'permission_denied'))
    const oidc = `${path}/app-1/oidc-client`
    orgApi.override('GET', oidc, () => ({
      status: 200,
      json: { client: null },
      headers: { ETag: '"0000000000000000000000000000000000000000000000000000000000000001"' },
    }))
    await orgLogin(page)
    await page.goto('/organization/applications')
    await page
      .getByRole('button', { name: 'Portal', exact: true })
      .filter({ visible: true })
      .click()
    const drawer = page.getByRole('dialog', { name: '应用详情' })
    await expect(drawer.getByText('Portal', { exact: true })).toBeVisible()
    app = { ...app, name: 'Updated portal', status: 'disabled' }
    const refresh = page.waitForResponse((response) =>
      [path, `${path}/app-1`].includes(new URL(response.url()).pathname.replace('/api/v1', '')),
    )
    await drawer.getByRole('button', { name: '刷新数据' }).click()
    expect(new URL((await refresh).url()).pathname).toBe(`/api/v1${path}`)
    await expect(drawer.getByText('Updated portal', { exact: true })).toBeVisible()
    await expect(drawer.getByRole('button', { name: /编辑应用|启用应用|停用应用/ })).toHaveCount(0)
    expect(orgApi.calls.filter((call) => call === `GET /api/v1${path}/app-1`)).toHaveLength(0)
    await drawer.getByRole('button', { name: 'OIDC 接入向导' }).click()
    const wizard = page.getByRole('dialog', { name: 'OIDC 接入向导' })
    await expect(wizard.getByLabel('客户端 ID')).toBeVisible()
    await expect(wizard.getByRole('checkbox', { name: 'openid' })).toBeChecked()
    await expect(wizard.getByRole('checkbox', { name: 'openid' })).toBeDisabled()
    await expect(wizard.getByRole('checkbox', { name: 'profile' })).toBeChecked()
    await expect(wizard.getByRole('checkbox', { name: 'email' })).toBeChecked()
    if (oidcWrite) {
      await expect(wizard.getByRole('button', { name: '创建客户端' })).toBeEnabled()
    } else {
      await expect(wizard.getByRole('button', { name: '创建客户端' })).toBeDisabled()
    }
    await wizard.getByRole('button', { name: '关闭', exact: true }).first().click()
    app = { ...app, name: 'Archived portal', status: 'archived' }
    await drawer.getByRole('button', { name: '刷新数据' }).click()
    await expect(drawer.getByText('Archived portal', { exact: true })).toBeVisible()
    await expect(drawer.getByRole('button', { name: 'OIDC 接入向导' })).toHaveCount(0)
    expect(orgApi.calls.filter((call) => call === `GET /api/v1${path}/app-1`)).toHaveLength(0)
  })
}

test('应用摘要刷新后目录不再包含应用时关闭抽屉', async ({ page, orgApi }) => {
  orgApi.modules.push('resources')
  orgApi.permissions = ['organization.applications.read', 'organization.oidc_clients.read']
  const path = '/organizations/org-first/applications'
  let visible = true
  orgApi.override('GET', path, () => ({
    status: 200,
    json: {
      items: visible
        ? [{ id: 'app-1', name: 'Portal', slug: 'portal', kind: 'web', status: 'active' }]
        : [],
      pagination: { page: 1, page_size: 20, total: visible ? 1 : 0, total_pages: visible ? 1 : 0 },
    },
  }))
  orgApi.override('GET', `${path}/app-1`, () => failure(403, 'permission_denied'))
  await orgLogin(page)
  await page.goto('/organization/applications')
  await page.getByLabel('应用状态').selectOption('active')
  await page.getByRole('button', { name: 'Portal', exact: true }).filter({ visible: true }).click()
  const drawer = page.getByRole('dialog', { name: '应用详情' })
  await expect(drawer.getByRole('button', { name: 'OIDC 接入向导' })).toBeVisible()
  visible = false
  await drawer.getByRole('button', { name: '刷新数据' }).click()
  await expect(drawer).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'OIDC 接入向导' })).toHaveCount(0)
  expect(orgApi.calls.filter((call) => call === `GET /api/v1${path}/app-1`)).toHaveLength(0)
})

test('有应用写权限时刷新仍读取应用详情', async ({ page, orgApi }) => {
  orgApi.modules.push('resources')
  orgApi.permissions = [
    'organization.applications.read',
    'organization.applications.write',
    'organization.oidc_clients.read',
  ]
  const path = '/organizations/org-first/applications'
  const app = { id: 'app-1', name: 'Portal', slug: 'portal', kind: 'web', status: 'active' }
  let name = 'Portal'
  orgApi.override('GET', path, () => ({
    status: 200,
    json: { items: [app], pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 } },
  }))
  orgApi.override('GET', `${path}/app-1`, () => ({
    status: 200,
    json: { ...app, name, description: null, contact_email: null, api_base_url: null },
    headers: { ETag: '"0000000000000000000000000000000000000000000000000000000000000001"' },
  }))
  await orgLogin(page)
  await page.goto('/organization/applications')
  await page.getByRole('button', { name: 'Portal', exact: true }).filter({ visible: true }).click()
  const drawer = page.getByRole('dialog', { name: '应用详情' })
  await expect(drawer.getByRole('button', { name: '编辑应用' })).toBeVisible()
  expect(orgApi.calls.filter((call) => call === `GET /api/v1${path}/app-1`)).toHaveLength(1)
  const listReads = orgApi.calls.filter((call) => call === `GET /api/v1${path}`).length
  name = 'Updated detail'
  await drawer.getByRole('button', { name: '刷新数据' }).click()
  await expect(drawer.getByText('Updated detail', { exact: true })).toBeVisible()
  await expect(drawer.getByRole('button', { name: '停用应用' })).toBeVisible()
  expect(orgApi.calls.filter((call) => call === `GET /api/v1${path}`)).toHaveLength(listReads)
  expect(orgApi.calls.filter((call) => call === `GET /api/v1${path}/app-1`)).toHaveLength(2)
})

test('应用详情关闭时取消请求，刷新权限和切换组织后清除旧数据', async ({ page, orgApi }) => {
  const { oidc } = configureOidcContract(orgApi)
  const detailPath = oidc.replace('/oidc-client', '')
  let release: () => void = () => {}
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(`**/api/v1${detailPath}`, async (route) => {
    await pending
    await route.abort()
  })
  await orgLogin(page)
  await page.goto('/organization/applications')
  try {
    const requested = page.waitForRequest(
      (request) => new URL(request.url()).pathname === `/api/v1${detailPath}`,
    )
    await page
      .getByRole('button', { name: 'Portal', exact: true })
      .filter({ visible: true })
      .click()
    await requested
    const drawer = page.getByRole('dialog', { name: '应用详情' })
    await expect(drawer.getByRole('status')).toBeVisible()
    const cancelled = page.waitForEvent('requestfailed', {
      predicate: (request) => new URL(request.url()).pathname === `/api/v1${detailPath}`,
    })
    await drawer.getByRole('button', { name: '关闭' }).click()
    await cancelled
  } finally {
    release()
  }
  await page.getByRole('link', { name: '个人账户', exact: true }).click()
  orgApi.permissions = ['organization.applications.read']
  await page.getByRole('button', { name: '刷新会话' }).click()
  await expect(page.getByRole('status').filter({ hasText: '会话已刷新' })).toBeVisible()
  await page.getByRole('link', { name: '组织应用', exact: true }).click()
  await expect(page.getByRole('button', { name: '创建应用' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Portal', exact: true })).toHaveCount(0)
  await page.getByRole('link', { name: '个人账户', exact: true }).click()
  await page.getByLabel('当前组织').selectOption('org-second')
  await page.getByRole('button', { name: '切换组织' }).click()
  await expect(page.getByRole('link', { name: '组织应用', exact: true })).toHaveCount(0)
  await expect(page.getByText('Portal', { exact: true })).toHaveCount(0)
})

function configureOidcContract(orgApi: OrgContractServer) {
  orgApi.modules.push('resources')
  orgApi.permissions = [
    'organization.applications.read',
    'organization.applications.write',
    'organization.oidc_clients.read',
    'organization.oidc_clients.write',
  ]
  orgApi.stepUp = false
  const app = {
    id: 'app-1',
    name: 'Portal',
    slug: 'portal',
    kind: 'web',
    status: 'active',
    description: null,
    contact_email: null,
    api_base_url: null,
  }
  const path = '/organizations/org-first/applications'
  const etag = (version: number) => `"${String(version).padStart(64, '0')}"`
  let version = 1
  let client: Record<string, unknown> | null = null
  let conflict = false
  const writes: string[] = []
  orgApi.override('GET', path, () => ({
    status: 200,
    json: {
      items: [{ id: app.id, name: app.name, slug: app.slug, kind: app.kind, status: app.status }],
      pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 },
    },
  }))
  orgApi.override('GET', `${path}/app-1`, () => ({
    status: 200,
    json: app,
    headers: { ETag: etag(version) },
  }))
  const oidc = `${path}/app-1/oidc-client`
  orgApi.override('GET', oidc, () => ({
    status: 200,
    json: { client },
    headers: { ETag: etag(version) },
  }))
  orgApi.override('POST', oidc, (request) => {
    const input = request.postDataJSON()
    if (request.headers()['if-match'] !== etag(version) || !request.headers()['idempotency-key']) {
      return failure(412, 'version_conflict')
    }
    writes.push('create')
    client = {
      id: 'client-1',
      ...input,
      name: 'Portal',
      description: null,
      grant_types: ['authorization_code'],
      active: true,
      scope_kind: 'organization',
      organization_id: 'org-first',
      application_id: 'app-1',
    }
    version++
    return {
      status: 201,
      json: { client, client_secret: 'synthetic-create' },
      headers: { ETag: etag(version) },
    }
  })
  orgApi.override('PUT', oidc, (request) => {
    if (!conflict) {
      conflict = true
      version++
      return failure(412, 'version_conflict')
    }
    if (request.headers()['if-match'] !== etag(version)) {
      return failure(412, 'version_conflict')
    }
    writes.push('update')
    client = { ...client, ...request.postDataJSON() }
    version++
    return { status: 200, json: { client }, headers: { ETag: etag(version) } }
  })
  orgApi.override('POST', `${oidc}/rotate-secret`, (request) => {
    if (request.headers()['if-match'] !== etag(version)) {
      return failure(412, 'version_conflict')
    }
    writes.push('rotate')
    version++
    return {
      status: 200,
      json: { client, client_secret: 'synthetic-rotate' },
      headers: { ETag: etag(version) },
    }
  })
  return { oidc, writes }
}

test('应用 OIDC 配置、冲突和一次性密钥轮换', async ({ page, orgApi }) => {
  const { oidc, writes } = configureOidcContract(orgApi)
  await orgLogin(page)
  await page.goto('/organization/applications')
  await page.getByRole('button', { name: 'Portal', exact: true }).filter({ visible: true }).click()
  await page.getByRole('button', { name: 'OIDC 接入向导' }).click()
  const wizard = page.getByRole('dialog', { name: 'OIDC 接入向导' })
  await expect(wizard.getByLabel('客户端 ID')).toBeVisible()
  expect(orgApi.calls.filter((call) => call === `GET /api/v1${oidc}`)).toHaveLength(1)
  await wizard.getByLabel('客户端 ID').fill('portal')
  await wizard.getByLabel('回调地址').fill('http://localhost/callback')
  await wizard.getByRole('button', { name: '创建客户端' }).click()
  await expect(wizard.getByText(/请检查客户端 ID/)).toBeVisible()
  await wizard.getByLabel('回调地址').fill('http://127.0.0.1:8080/login/oauth2/code/keylo')
  await wizard.getByRole('button', { name: '创建客户端' }).click()
  await expect(wizard.getByText(/密钥仅显示一次/)).toBeVisible()
  await wizard.getByRole('button', { name: '已安全保存' }).click()
  await wizard.getByRole('button', { name: '保存配置' }).click()
  await wizard.getByRole('button', { name: '确认最新版本' }).click()
  await wizard.getByRole('button', { name: '保存配置' }).click()
  await expect(wizard.getByText(/配置已发生变化/)).toBeHidden()
  await wizard.getByRole('button', { name: '轮换密钥' }).click()
  await wizard.getByRole('button', { name: '确认轮换' }).click()
  await expect(wizard.getByText(/密钥仅显示一次/)).toBeVisible()
  expect(writes).toEqual(['create', 'update', 'rotate'])
  expect(
    await page.evaluate(() =>
      [...Object.values(localStorage), ...Object.values(sessionStorage)].some(
        (value) => value.includes('synthetic-create') || value.includes('synthetic-rotate'),
      ),
    ),
  ).toBe(false)
  await wizard.getByRole('button', { name: '已安全保存' }).click()
  await wizard.getByRole('button', { name: '关闭', exact: true }).first().click()
  await page.getByRole('button', { name: 'OIDC 接入向导' }).click()
  await expect(page.getByRole('dialog', { name: 'OIDC 接入向导' }).locator('code')).toHaveCount(0)
})
