import '@/styles/index.css'

import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page } from 'vitest/browser'

import { KeyloError, keyloClient } from './client'
import type { Session } from './contracts'
import { PlatformWorkloadIdentitiesPage } from './platform-workload-identities'
import { keyloQueries, useKeylo } from './store'

const certificate = '-----BEGIN CERTIFICATE-----\nMAMCAQA=\n-----END CERTIFICATE-----'
const candidate = {
  principal_id: 'device-1',
  principal_type: 'device' as const,
  display_name: '设备一',
}
const binding = {
  id: 'binding-1',
  principal_id: candidate.principal_id,
  principal_type: candidate.principal_type,
  trust_domain: 'example.test',
  workload_path: '/workload/device',
  status: 'active' as const,
  not_before: '2026-01-01T00:00:00Z',
  not_after: '2027-01-01T00:00:00Z',
}
const etag = '"' + 'a'.repeat(64) + '"'
const pagination = { page: 1, page_size: 20, total: 0, total_pages: 0 }
const permissions: Session['platform_permissions'] = [
  'platform.workload_identities.read',
  'platform.workload_identities.write',
  'platform.private_ca.trust_domains.read',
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
  vi.spyOn(keyloClient, 'listPlatformWorkloadIdentities').mockResolvedValue({
    items: [],
    pagination,
  })
  const candidates = vi
    .spyOn(keyloClient, 'listPlatformWorkloadIdentityCandidates')
    .mockResolvedValue({
      items: [candidate],
      pagination: { page: 1, page_size: 10, total: 1, total_pages: 1 },
    })
  const create = vi
    .spyOn(keyloClient, 'createPlatformWorkloadIdentity')
    .mockResolvedValue({ data: binding, etag })
  const detail = vi
    .spyOn(keyloClient, 'getPlatformWorkloadIdentity')
    .mockResolvedValue({ data: binding, etag })
  const receipt = vi.spyOn(keyloClient, 'getOperation')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  root.render(
    <StrictMode>
      <QueryClientProvider client={keyloQueries}>
        <PlatformWorkloadIdentitiesPage />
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
  return { candidates, create, detail, receipt }
}

test('拒绝私钥和证书链，搜索候选后确认并读取详情', async () => {
  const { candidates, create, detail } = mount()
  await page.getByRole('button', { name: '创建工作负载身份' }).click()
  const dialog = page.getByRole('dialog', { name: '创建工作负载身份' })
  const pem = dialog.getByRole('textbox', { name: '公开叶证书（PEM）' })
  await pem.fill('-----BEGIN PRIVATE KEY-----\nMAMCAQA=\n-----END PRIVATE KEY-----')
  await expect.element(pem).toHaveValue('')
  await pem.fill(certificate + '\n' + certificate)
  await expect.element(pem).toHaveValue('')
  await pem.fill(certificate)
  const search = dialog.getByRole('searchbox', { name: '搜索主体 ID 或名称' })
  await search.fill('设备')
  await dialog.getByRole('button', { name: '查询', exact: true }).click()
  await dialog.getByRole('radio', { name: /设备一/ }).click()
  await dialog.getByRole('button', { name: '创建工作负载身份' }).click()
  await expect.element(dialog.getByText(/将提交一张公开叶证书/)).toBeVisible()
  expect(create).not.toHaveBeenCalled()
  await dialog.getByRole('button', { name: '确认' }).click()
  await expect.element(page.getByRole('dialog', { name: '工作负载身份详情' })).toBeVisible()
  expect(candidates).toHaveBeenCalledWith(
    expect.objectContaining({ q: '设备', page: 1 }),
    expect.any(AbortSignal),
  )
  expect(create.mock.calls[0]?.[0]).toEqual({
    certificate_pem: certificate,
    principal: { type: 'existing', principal_id: 'device-1' },
  })
  expect(detail).toHaveBeenCalledWith(binding.id, expect.any(AbortSignal))
})

test('新建设备只在确认时提交，撤权清理输入', async () => {
  const { create } = mount()
  await page.getByRole('button', { name: '创建工作负载身份' }).click()
  const dialog = page.getByRole('dialog', { name: '创建工作负载身份' })
  await dialog.getByRole('textbox', { name: '公开叶证书（PEM）' }).fill(certificate)
  await dialog.getByRole('radio', { name: '新建设备主体' }).click()
  await dialog.getByRole('textbox', { name: '设备显示名称' }).fill('  设备二  ')
  const session = useKeylo.getState().session!
  useKeylo.getState().setSession({ ...session, platform_permissions: permissions.slice(0, 2) })
  await expect.element(page.getByRole('dialog')).not.toBeInTheDocument()
  useKeylo.getState().setSession(session)
  await page.getByRole('button', { name: '创建工作负载身份' }).click()
  await expect.element(page.getByRole('textbox', { name: '公开叶证书（PEM）' })).toHaveValue('')
  expect(create).not.toHaveBeenCalled()
})

test('缺少信任域读取权限不显示创建入口', async () => {
  const { candidates, create } = mount(permissions.slice(0, 2))
  await expect.element(page.getByRole('heading', { name: '平台工作负载身份' })).toBeVisible()
  await expect
    .element(page.getByRole('button', { name: '创建工作负载身份' }))
    .not.toBeInTheDocument()
  expect(candidates).not.toHaveBeenCalled()
  expect(create).not.toHaveBeenCalled()
})

test('结果未知只查询原回执并打开详情', async () => {
  const { create, receipt } = mount()
  create.mockRejectedValueOnce(
    new KeyloError(503, { code: 'unavailable', message: '', request_id: 'req' }),
  )
  receipt.mockRejectedValueOnce(
    new KeyloError(404, { code: 'not_found', message: '', request_id: 'req' }),
  )
  receipt.mockImplementation(async (id) => ({
    operation_id: id,
    status: 'completed',
    resource_id: binding.id,
    audit_event_id: 'event-1',
  }))
  await page.getByRole('button', { name: '创建工作负载身份' }).click()
  const dialog = page.getByRole('dialog', { name: '创建工作负载身份' })
  await dialog.getByRole('textbox', { name: '公开叶证书（PEM）' }).fill(certificate)
  await dialog.getByRole('radio', { name: '新建设备主体' }).click()
  await dialog.getByRole('textbox', { name: '设备显示名称' }).fill('设备二')
  await dialog.getByRole('button', { name: '创建工作负载身份' }).click()
  await dialog.getByRole('button', { name: '确认' }).click()
  await dialog.getByRole('button', { name: '查询结果' }).click()
  await expect.element(page.getByRole('dialog', { name: '工作负载身份详情' })).toBeVisible()
  expect(create).toHaveBeenCalledTimes(1)
  expect(receipt.mock.calls[0]?.[0]).toBe(receipt.mock.calls[1]?.[0])
})
