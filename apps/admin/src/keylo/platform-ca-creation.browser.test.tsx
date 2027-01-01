import '@/styles/index.css'

import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page } from 'vitest/browser'

import { KeyloError, keyloClient } from './client'
import type { Session } from './contracts'
import { PlatformCertificateProfilesPage } from './platform-certificate-profiles'
import { PlatformTrustDomainsPage } from './platform-trust-domains'
import { keyloQueries, useKeylo } from './store'

const domain = { id: 'domain-1', name: 'example.test', status: 'active' as const }
const profile = {
  id: 'profile-1',
  name: 'Server',
  trust_domain_id: domain.id,
  trust_domain: domain.name,
  version: '9007199254740993',
  profile_type: 'server' as const,
  status: 'draft' as const,
  activation_available: true,
}
const etag = `"${'a'.repeat(64)}"`
const permissions: Session['platform_permissions'] = [
  'platform.private_ca.trust_domains.read',
  'platform.private_ca.trust_domains.write',
  'platform.private_ca.profiles.read',
  'platform.private_ca.profiles.write',
]
const pagination = { page: 1, page_size: 20, total: 0, total_pages: 0 }

function mount(profilePage = false, granted = permissions) {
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
  const listDomains = vi.spyOn(keyloClient, 'listPlatformTrustDomains').mockResolvedValue({
    items: [domain],
    pagination: { ...pagination, total: 1, total_pages: 1 },
  })
  vi.spyOn(keyloClient, 'listPlatformCertificateProfiles').mockResolvedValue({
    items: [],
    pagination,
  })
  const createDomain = vi
    .spyOn(keyloClient, 'createPlatformTrustDomain')
    .mockResolvedValue({ data: domain, etag })
  const createProfile = vi
    .spyOn(keyloClient, 'createPlatformCertificateProfile')
    .mockResolvedValue({ data: profile, etag })
  const readDomain = vi
    .spyOn(keyloClient, 'getPlatformTrustDomain')
    .mockResolvedValue({ data: domain, etag })
  const readProfile = vi
    .spyOn(keyloClient, 'getPlatformCertificateProfile')
    .mockResolvedValue({ data: profile, etag })
  const receipt = vi.spyOn(keyloClient, 'getOperation')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  root.render(
    <StrictMode>
      <QueryClientProvider client={keyloQueries}>
        {profilePage ? <PlatformCertificateProfilesPage /> : <PlatformTrustDomainsPage />}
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
  return { listDomains, createDomain, createProfile, readDomain, readProfile, receipt }
}

test('信任域创建先校验并确认，成功后打开详情', async () => {
  const { createDomain, readDomain } = mount()
  await page.getByRole('button', { name: '创建信任域' }).click()
  const dialog = page.getByRole('dialog', { name: '创建信任域' })
  await dialog.getByRole('button', { name: '创建信任域' }).click()
  const name = dialog.getByRole('textbox', { name: '信任域名' })
  await expect.element(name).toHaveFocus()
  await name.fill(' Example.TEST ')
  await dialog.getByRole('button', { name: '创建信任域' }).click()
  await expect.element(dialog.getByText('example.test')).toBeVisible()
  expect(createDomain).not.toHaveBeenCalled()
  await dialog.getByRole('button', { name: '确认' }).click()
  await expect.element(page.getByRole('dialog', { name: '信任域详情' })).toBeVisible()
  expect(createDomain.mock.calls[0]?.[0]).toEqual({ name: 'example.test' })
  expect(readDomain).toHaveBeenCalledWith(domain.id, expect.any(AbortSignal))
})

test('策略只选择活跃域，保留大整数版本并打开草稿', async () => {
  const { listDomains, createProfile, readProfile } = mount(true)
  await page.getByRole('button', { name: '创建签发策略版本' }).click()
  const dialog = page.getByRole('dialog', { name: '创建签发策略版本' })
  await dialog.getByRole('radio', { name: 'example.test' }).click()
  await dialog.getByRole('textbox', { name: '名称' }).fill('Server')
  await dialog.getByRole('textbox', { name: '版本' }).fill(profile.version)
  await dialog.getByRole('button', { name: '创建签发策略版本' }).click()
  expect(createProfile).not.toHaveBeenCalled()
  await dialog.getByRole('button', { name: '确认' }).click()
  await expect.element(page.getByRole('dialog', { name: '证书签发策略详情' })).toBeVisible()
  expect(listDomains).toHaveBeenCalledWith(
    expect.objectContaining({ status: 'active' }),
    expect.any(AbortSignal),
  )
  expect(createProfile.mock.calls[0]?.[0]).toEqual({
    name: 'Server',
    trust_domain_id: domain.id,
    version: profile.version,
    profile_type: 'server',
  })
  expect(readProfile).toHaveBeenCalledWith(profile.id, expect.any(AbortSignal))
})

test('冲突保留输入，未知结果只查询原回执', async () => {
  const { createDomain, receipt } = mount()
  createDomain
    .mockRejectedValueOnce(
      new KeyloError(409, {
        code: 'trust_domain_name_conflict',
        message: 'conflict',
        request_id: 'req-1',
      }),
    )
    .mockRejectedValueOnce(
      new KeyloError(0, {
        code: 'network_error',
        message: 'unknown',
        request_id: 'req-2',
      }),
    )
  receipt
    .mockRejectedValueOnce(
      new KeyloError(404, {
        code: 'not_found',
        message: 'not found',
        request_id: 'req-3',
      }),
    )
    .mockImplementation(async (id) => ({
      operation_id: id,
      status: 'completed',
      resource_id: domain.id,
      audit_event_id: 'event-1',
    }))
  await page.getByRole('button', { name: '创建信任域' }).click()
  const dialog = page.getByRole('dialog', { name: '创建信任域' })
  await dialog.getByRole('textbox', { name: '信任域名' }).fill(domain.name)
  await dialog.getByRole('button', { name: '创建信任域' }).click()
  await dialog.getByRole('button', { name: '确认' }).click()
  await expect.element(dialog.getByText('此信任域名已存在。')).toBeVisible()
  await dialog.getByRole('button', { name: '上一步' }).click()
  await expect.element(dialog.getByRole('textbox', { name: '信任域名' })).toHaveValue(domain.name)
  await dialog.getByRole('textbox', { name: '信任域名' }).fill('example.test ')
  await dialog.getByRole('button', { name: '创建信任域' }).click()
  await dialog.getByRole('button', { name: '确认' }).click()
  await expect.element(dialog.getByRole('button', { name: '查询结果' })).toBeVisible()
  await dialog.getByRole('button', { name: '查询结果' }).click()
  await expect.element(page.getByRole('dialog', { name: '信任域详情' })).toBeVisible()
  expect(createDomain).toHaveBeenCalledTimes(2)
  expect(receipt).toHaveBeenCalledTimes(2)
})

test('缺少父域读取权限时不显示策略创建入口', async () => {
  const { listDomains, createProfile } = mount(true, [
    'platform.private_ca.profiles.read',
    'platform.private_ca.profiles.write',
  ])
  await expect.element(page.getByRole('heading', { name: '平台证书签发策略' })).toBeVisible()
  await expect
    .element(page.getByRole('button', { name: '创建签发策略版本' }))
    .not.toBeInTheDocument()
  expect(listDomains).not.toHaveBeenCalled()
  expect(createProfile).not.toHaveBeenCalled()
})

test('创建期间撤回权限会关闭表单，再次授权不恢复旧输入', async () => {
  const { createDomain } = mount()
  await page.getByRole('button', { name: '创建信任域' }).click()
  await page.getByRole('dialog').getByRole('textbox', { name: '信任域名' }).fill('old.example.test')
  const session = useKeylo.getState().session!
  useKeylo.getState().setSession({
    ...session,
    platform_permissions: ['platform.private_ca.trust_domains.read'],
  })
  await expect.element(page.getByRole('dialog')).not.toBeInTheDocument()
  await expect.element(page.getByRole('button', { name: '创建信任域' })).not.toBeInTheDocument()
  useKeylo.getState().setSession(session)
  await page.getByRole('button', { name: '创建信任域' }).click()
  await expect
    .element(page.getByRole('dialog').getByRole('textbox', { name: '信任域名' }))
    .toHaveValue('')
  expect(createDomain).not.toHaveBeenCalled()
})
