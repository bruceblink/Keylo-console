import '@/styles/index.css'

import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page } from 'vitest/browser'

import { KeyloError, keyloClient } from './client'
import type { Session } from './contracts'
import { PlatformIdentitySourcesPage } from './platform-identity-sources'
import { keyloQueries, useKeylo } from './store'

const input = {
  name: 'staff-login',
  display_name: '员工登录',
  issuer: 'https://issuer.example',
  client_id: 'keylo',
  client_secret: 'browser-test-secret',
  redirect_uri: 'https://keylo.example/v1/upstream/oidc/callback',
}
const source = {
  id: 'source-1',
  name: input.name,
  display_name: input.display_name,
  source_type: 'oidc_upstream' as const,
  active: false,
  connection: {
    issuer: input.issuer,
    client_id: input.client_id,
    redirect_uri: input.redirect_uri,
    credential_configured: true,
  },
}
const etag = `"${'a'.repeat(64)}"`
const permissions: Session['platform_permissions'] = [
  'platform.identity_sources.read',
  'platform.identity_sources.write',
]

function mount(granted = permissions) {
  const previous = useKeylo.getState()
  keyloQueries.clear()
  useKeylo.setState({
    bootstrap: {
      installation: 'ready',
      mode: 'standalone-admin',
      site_name: 'Keylo',
      public_url: null,
      mfa_setup_available: true,
      mfa_setup_required: false,
      modules: ['resources', 'organization-management'],
      login_methods: ['password'],
      api_version: '1',
      csrf_token: 'test',
    },
    session: {
      user: { id: 'admin', name: 'Admin' },
      organizations: [],
      permissions: [],
      platform_permissions: granted,
      csrf_token: 'test',
    },
    scopeVersion: 1,
    deniedPaths: [],
    transitioning: false,
    logoutUncertain: false,
    organizationUncertain: false,
  })
  vi.spyOn(keyloClient, 'listPlatformIdentitySources').mockResolvedValue({
    items: [source],
    pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 },
  })
  const detail = vi
    .spyOn(keyloClient, 'getPlatformIdentitySource')
    .mockResolvedValue({ data: source, etag })
  const create = vi
    .spyOn(keyloClient, 'createPlatformIdentitySource')
    .mockResolvedValue({ data: source, etag })
  const update = vi
    .spyOn(keyloClient, 'replacePlatformIdentitySource')
    .mockResolvedValue({ data: source, etag: `"${'b'.repeat(64)}"` })
  const receipt = vi.spyOn(keyloClient, 'getOperation')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  root.render(
    <StrictMode>
      <QueryClientProvider client={keyloQueries}>
        <PlatformIdentitySourcesPage />
      </QueryClientProvider>
    </StrictMode>,
  )
  onTestFinished(() => {
    root.unmount()
    host.remove()
    keyloQueries.clear()
    useKeylo.setState(previous, true)
    vi.restoreAllMocks()
  })
  return { create, update, detail, receipt }
}

async function fillCreate() {
  const dialog = page.getByRole('dialog', { name: '创建身份源' })
  await dialog.getByLabelText('名称', { exact: true }).fill(input.name)
  await dialog.getByLabelText('显示名称').fill(input.display_name)
  await dialog.getByLabelText('发行者地址').fill(input.issuer)
  await dialog.getByLabelText('客户端 ID').fill(input.client_id)
  await dialog.getByLabelText('回调地址').fill(input.redirect_uri)
  await dialog.getByLabelText('客户端密钥').fill(input.client_secret)
  return dialog
}

test('创建身份源先核对公开字段，成功后读取详情且不展示密钥', async () => {
  const { create, detail } = mount()
  await page.getByRole('button', { name: '创建身份源' }).click()
  const dialog = await fillCreate()
  await dialog.getByRole('button', { name: '创建身份源' }).click()
  await expect.element(dialog.getByText('本次操作包含客户端密钥。')).toBeVisible()
  expect(document.body.innerText).not.toContain(input.client_secret)
  expect(create).not.toHaveBeenCalled()
  await dialog.getByRole('button', { name: '确认' }).click()
  await expect.element(page.getByRole('dialog', { name: '身份源详情' })).toBeVisible()
  expect(create.mock.calls[0]?.[0]).toEqual(input)
  expect(detail).toHaveBeenCalledWith(source.id, expect.any(AbortSignal))
})

test('编辑保留密钥，轮换需要单独选择，冲突刷新详情', async () => {
  const { update, detail } = mount()
  await page.getByRole('button', { name: '查看身份源详情 staff-login' }).click()
  const drawer = page.getByRole('dialog', { name: '身份源详情' })
  await drawer.getByRole('button', { name: '编辑身份源' }).click()
  const dialog = page.getByRole('dialog', { name: '编辑身份源' })
  await expect.element(dialog.getByLabelText('客户端密钥')).not.toBeInTheDocument()
  await dialog.getByLabelText('显示名称').fill('新名称')
  await dialog.getByRole('button', { name: '编辑身份源' }).click()
  update.mockRejectedValueOnce(
    new KeyloError(412, { code: 'version_conflict', message: '', request_id: 'req' }),
  )
  await dialog.getByRole('button', { name: '确认' }).click()
  await expect.element(drawer.getByText('记录已变化。请核对最新内容后重新确认。')).toBeVisible()
  expect(update.mock.calls[0]?.[1]).toEqual({ display_name: '新名称' })
  expect(detail.mock.calls.length).toBeGreaterThan(1)
})

test('结果未知只查询原回执，权限不足隐藏创建', async () => {
  const { create, receipt } = mount(permissions.slice(0, 1))
  await expect.element(page.getByRole('heading', { name: '平台身份源' })).toBeVisible()
  await expect.element(page.getByRole('button', { name: '创建身份源' })).not.toBeInTheDocument()
  const session = useKeylo.getState().session!
  useKeylo.getState().setSession({ ...session, platform_permissions: permissions })
  create.mockRejectedValueOnce(
    new KeyloError(503, { code: 'unavailable', message: '', request_id: 'req' }),
  )
  receipt.mockRejectedValueOnce(
    new KeyloError(404, { code: 'not_found', message: '', request_id: 'req' }),
  )
  receipt.mockImplementation(async (id) => ({
    operation_id: id,
    status: 'completed',
    resource_id: source.id,
    audit_event_id: 'event-1',
  }))
  await page.getByRole('button', { name: '创建身份源' }).click()
  const dialog = await fillCreate()
  await dialog.getByRole('button', { name: '创建身份源' }).click()
  await dialog.getByRole('button', { name: '确认' }).click()
  await dialog.getByRole('button', { name: '查询结果' }).click()
  await expect.element(page.getByRole('dialog', { name: '身份源详情' })).toBeVisible()
  expect(create).toHaveBeenCalledTimes(1)
  expect(receipt.mock.calls[0]?.[0]).toBe(receipt.mock.calls[1]?.[0])
})
