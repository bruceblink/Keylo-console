import { expect } from '@playwright/test'

import { failure } from './contract-server'
import { test } from './org-contract-cases'
import { orgLogin } from './org-contract-ui'

test('应用 OIDC 配置、冲突和一次性密钥轮换', async ({ page, orgApi }) => {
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
  await orgLogin(page)
  await page.goto('/organization/applications')
  await page.getByRole('button', { name: 'Portal', exact: true }).filter({ visible: true }).click()
  await page.getByRole('button', { name: 'OIDC 接入向导' }).click()
  const wizard = page.getByRole('dialog', { name: 'OIDC 接入向导' })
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
