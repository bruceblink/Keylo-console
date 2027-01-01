import '@/styles/index.css'

import { QueryClientProvider } from '@tanstack/react-query'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { keyloClient } from './client'
import type { Session } from './contracts'
import { PlatformCertificatesPage } from './platform-certificates'
import { keyloQueries, useKeylo } from './store'

const session: Session = {
  user: { id: 'admin', name: 'Admin' },
  organizations: [],
  active_organization_id: undefined,
  permissions: [],
  platform_permissions: ['platform.private_ca.certificates.read'],
  csrf_token: 'test-csrf',
}
const alert = {
  certificate_id: 'cert-1',
  subject: 'Example subject',
  trust_domain: 'example.test',
  not_after: '2026-12-30T00:00:00Z',
  severity: 'expired' as const,
  renewal_status: 'failed' as const,
  recovery_status: 'succeeded' as const,
}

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
    pagination: { page: 1, page_size: 20, total: 0, total_pages: 0 },
  })
  const read = vi
    .spyOn(keyloClient, 'listPlatformCertificateRenewalAlerts')
    .mockImplementation(async (params) => ({
      items: [{ ...alert, certificate_id: `cert-${params.page}` }],
      pagination: { page: params.page ?? 1, page_size: 20, total: 25, total_pages: 2 },
    }))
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
  return { read }
}

test('告警切换支持键盘、筛选重置分页、撤权清屏和恢复后重新读取', async () => {
  const { read } = initialize()
  const switcher = page.getByRole('radio', { name: '续期告警' })
  await expect.element(page.getByRole('radio', { name: '证书', checked: true })).toBeVisible()
  expect(read).not.toHaveBeenCalled()
  switcher.element().focus()
  await userEvent.keyboard('{Space}')
  await expect.element(page.getByText('Example subject')).toBeVisible()
  await expect.element(page.getByText('失败', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '下一页' }).click()
  await expect.element(page.getByText('cert-2')).toBeVisible()
  await page.getByRole('combobox', { name: '到期窗口' }).selectOptions('7')
  await expect.element(page.getByText('cert-1')).toBeVisible()
  expect(read.mock.calls.at(-1)?.[0]).toMatchObject({ page: 1, within_days: 7 })
  await page.getByRole('combobox', { name: '告警级别' }).selectOptions('expired')
  await expect.poll(() => read.mock.calls.at(-1)?.[0].severity).toBe('expired')
  const version = useKeylo.getState().scopeVersion
  const readsBeforeRevocation = read.mock.calls.length
  useKeylo.getState().setSession({ ...session, platform_permissions: [] })
  await expect.element(page.getByText('Example subject')).not.toBeInTheDocument()
  expect(useKeylo.getState().scopeVersion).toBe(version + 1)
  expect(keyloQueries.getQueryCache().getAll()).toHaveLength(0)

  useKeylo.getState().setSession(session)
  await expect.element(page.getByRole('radio', { name: '证书', checked: true })).toBeVisible()
  await page.getByRole('radio', { name: '续期告警' }).click()
  await expect.element(page.getByText('Example subject')).toBeVisible()
  expect(read.mock.calls.length).toBeGreaterThan(readsBeforeRevocation)
})

test('告警读取失败可以重试，空结果保留筛选和证书视图', async () => {
  const { read } = initialize()
  read.mockRejectedValueOnce(new Error('test failure')).mockResolvedValue({
    items: [],
    pagination: { page: 1, page_size: 20, total: 0, total_pages: 0 },
  })
  await page.getByRole('radio', { name: '续期告警' }).click()
  const retry = page.getByRole('button', { name: '重试' })
  await expect.element(retry).toBeVisible()
  await retry.click()
  await expect.element(page.getByText('没有符合条件的续期告警。')).toBeVisible()
  await page.getByRole('radio', { name: '证书', exact: true }).click()
  await expect.element(page.getByRole('combobox', { name: '状态', exact: true })).toBeVisible()
})

test('切换视图保留证书状态和告警窗口', async () => {
  initialize()
  const status = page.getByRole('combobox', { name: '状态', exact: true })
  await status.selectOptions('revoked')
  await page.getByRole('radio', { name: '续期告警' }).click()
  const window = page.getByRole('combobox', { name: '到期窗口' })
  await window.selectOptions('90')
  await page.getByRole('radio', { name: '证书', exact: true }).click()
  await expect.element(status).toHaveValue('revoked')
  await page.getByRole('radio', { name: '续期告警' }).click()
  await expect.element(window).toHaveValue('90')
})

test('重置只清除当前视图的筛选并返回第一页', async () => {
  const { read } = initialize()
  const status = page.getByRole('combobox', { name: '状态', exact: true })
  await status.selectOptions('revoked')
  await page.getByRole('radio', { name: '续期告警' }).click()
  await page.getByRole('combobox', { name: '到期窗口' }).selectOptions('90')
  await page.getByRole('combobox', { name: '告警级别' }).selectOptions('expired')
  await page.getByRole('button', { name: '重置筛选' }).click()
  await expect.element(page.getByRole('combobox', { name: '到期窗口' })).toHaveValue('30')
  await expect.element(page.getByRole('combobox', { name: '告警级别' })).toHaveValue('')
  await expect
    .poll(() => read.mock.calls.at(-1)?.[0])
    .toMatchObject({
      page: 1,
      within_days: 30,
      severity: undefined,
    })
  await page.getByRole('radio', { name: '证书', exact: true }).click()
  await expect.element(status).toHaveValue('revoked')
  await page.getByRole('button', { name: '重置筛选' }).click()
  await expect.element(status).toHaveValue('')
})
