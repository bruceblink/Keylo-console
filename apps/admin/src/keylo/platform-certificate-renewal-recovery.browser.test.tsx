import '@/styles/index.css'

import { QueryClientProvider } from '@tanstack/react-query'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { KeyloError, keyloClient } from './client'
import type { Session } from './contracts'
import { PlatformCertificatesPage } from './platform-certificates'
import { keyloQueries, useKeylo } from './store'

const session: Session = {
  user: { id: 'admin', name: 'Admin' },
  organizations: [],
  active_organization_id: undefined,
  permissions: [],
  platform_permissions: [
    'platform.private_ca.certificates.read',
    'platform.private_ca.certificates.write',
  ],
  csrf_token: 'test-csrf',
}
const alert = {
  certificate_id: 'cert-1',
  subject: 'Example subject',
  trust_domain: 'example.test',
  not_after: '2027-01-05T00:00:00Z',
  severity: 'expiring' as const,
  renewal_status: 'failed' as const,
  recovery_status: null,
}
const pagination = { page: 1, page_size: 20, total: 1, total_pages: 1 }
const etag = `"${'a'.repeat(64)}"`

test('已过期证书保留续期和恢复历史，但不提供恢复入口', async () => {
  const { list, read, write } = initialize()
  list.mockResolvedValue({
    items: [
      {
        ...alert,
        not_after: '2026-12-29T00:00:00Z',
        severity: 'expired',
        recovery_status: 'failed',
      },
    ],
    pagination,
  })
  await page.getByRole('radio', { name: '续期告警' }).click()
  const row = page.getByRole('row').filter({ hasText: 'Example subject' })
  await expect.element(row.getByText('已过期')).toBeVisible()
  expect(row.element().textContent.match(/失败/g)).toHaveLength(2)
  await expect.element(row.getByRole('button', { name: /恢复证书/ })).not.toBeInTheDocument()
  expect(read).not.toHaveBeenCalled()
  expect(write).not.toHaveBeenCalled()
})

function initialize() {
  const previous = useKeylo.getState()
  keyloQueries.clear()
  useKeylo.setState({
    session,
    scopeVersion: 1,
    deniedPaths: [],
    transitioning: false,
    logoutUncertain: false,
    organizationUncertain: false,
  })
  vi.spyOn(keyloClient, 'listPlatformCertificates').mockResolvedValue({
    items: [],
    pagination: { ...pagination, total: 0, total_pages: 0 },
  })
  const list = vi
    .spyOn(keyloClient, 'listPlatformCertificateRenewalAlerts')
    .mockResolvedValue({ items: [alert], pagination })
  const read = vi
    .spyOn(keyloClient, 'getPlatformCertificateRenewalRecovery')
    .mockResolvedValue({ data: { certificate_id: 'cert-1' }, etag })
  const write = vi
    .spyOn(keyloClient, 'queuePlatformCertificateRenewalRecovery')
    .mockResolvedValue({ certificate_id: 'cert-1', status: 'queued' })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  root.render(
    <QueryClientProvider client={keyloQueries}>
      <PlatformCertificatesPage />
    </QueryClientProvider>,
  )
  onTestFinished(() => {
    root.unmount()
    host.remove()
    keyloQueries.clear()
    useKeylo.setState(previous, true)
    vi.restoreAllMocks()
  })
  return { list, read, write }
}

test('键盘打开恢复确认，取消不写入，确认后刷新告警', async () => {
  const { list, read, write } = initialize()
  await page.getByRole('radio', { name: '续期告警' }).click()
  const entry = page.getByRole('button', { name: '恢复证书 cert-1 的续期' })
  await expect.element(entry).toBeVisible()
  entry.element().focus()
  await userEvent.keyboard('{Enter}')
  const drawer = page.getByRole('dialog', { name: '恢复续期' })
  await expect.element(drawer.getByText(/查询原签发请求/)).toBeVisible()
  expect(read).toHaveBeenCalledWith('cert-1', expect.any(AbortSignal))
  await drawer.getByRole('button', { name: '恢复续期' }).click()
  await expect.element(drawer.getByRole('button', { name: '取消' })).toHaveFocus()
  await drawer.getByRole('button', { name: '取消' }).click()
  expect(write).not.toHaveBeenCalled()
  await drawer.getByRole('button', { name: '恢复续期' }).click()
  const before = list.mock.calls.length
  await drawer.getByRole('button', { name: '确认恢复' }).click()
  await expect.element(drawer).not.toBeInTheDocument()
  expect(write).toHaveBeenCalledWith('cert-1', etag, expect.any(String), undefined)
  await expect.poll(() => list.mock.calls.length).toBeGreaterThan(before)
})

test('撤销写权限会关闭确认，保留只读告警且不提交', async () => {
  const { write } = initialize()
  await page.getByRole('radio', { name: '续期告警' }).click()
  await page.getByRole('button', { name: '恢复证书 cert-1 的续期' }).click()
  const drawer = page.getByRole('dialog', { name: '恢复续期' })
  await drawer.getByRole('button', { name: '恢复续期' }).click()
  useKeylo.getState().setSession({
    ...session,
    platform_permissions: ['platform.private_ca.certificates.read'],
  })
  await expect.element(drawer).not.toBeInTheDocument()
  await page.getByRole('radio', { name: '续期告警' }).click()
  await expect.element(page.getByText('Example subject')).toBeVisible()
  await expect.element(page.getByRole('button', { name: /恢复证书/ })).not.toBeInTheDocument()
  useKeylo.getState().setSession(session)
  await expect.element(drawer).not.toBeInTheDocument()
  await page.getByRole('radio', { name: '续期告警' }).click()
  await expect.element(page.getByRole('button', { name: /恢复证书/ })).toBeVisible()
  await expect.element(drawer).not.toBeInTheDocument()
  expect(write).not.toHaveBeenCalled()
})

test('读取恢复版本时写权限已撤销，刷新会话后保留只读告警', async () => {
  const { read, write } = initialize()
  read.mockRejectedValueOnce(
    new KeyloError(403, { code: 'permission_denied', message: '', request_id: '' }),
  )
  const readonly: Session = {
    ...session,
    platform_permissions: ['platform.private_ca.certificates.read'],
  }
  const refresh = vi.spyOn(keyloClient, 'session').mockResolvedValue(readonly)
  await page.getByRole('radio', { name: '续期告警' }).click()
  await page.getByRole('button', { name: '恢复证书 cert-1 的续期' }).click()
  await expect.poll(() => refresh.mock.calls.length).toBe(1)
  await expect.element(page.getByRole('dialog', { name: '恢复续期' })).not.toBeInTheDocument()
  await page.getByRole('radio', { name: '续期告警' }).click()
  await expect.element(page.getByText('Example subject')).toBeVisible()
  await expect.element(page.getByRole('button', { name: /恢复证书/ })).not.toBeInTheDocument()
  expect(useKeylo.getState().deniedPaths).toEqual([])
  expect(write).not.toHaveBeenCalled()
})
