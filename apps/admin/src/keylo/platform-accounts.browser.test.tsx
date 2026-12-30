import '@/styles/index.css'

import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { KeyloError, keyloClient } from './client'
import type { Session } from './contracts'
import type { PlatformAccount } from './platform-account-contracts'
import { PlatformAccountsPage } from './platform-accounts'
import { keyloQueries, useKeylo } from './store'

const account: PlatformAccount = {
  id: 'user-1',
  name: 'alice',
  user_class: 'internal_employee',
  status: 'active',
}
const etag = `"${'a'.repeat(64)}"`
const session: Session = {
  user: { id: 'admin', name: 'Admin' },
  organizations: [],
  active_organization_id: undefined,
  permissions: [],
  platform_permissions: ['platform.accounts.read'],
  csrf_token: 'test-csrf',
}

function initialize(writable = false, target: PlatformAccount = account) {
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
      csrf_token: 'test-csrf',
    },
    session: writable
      ? { ...session, platform_permissions: ['platform.accounts.read', 'platform.accounts.write'] }
      : session,
    scopeVersion: 1,
    deniedPaths: [],
    transitioning: false,
    logoutUncertain: false,
    organizationUncertain: false,
  })
  const list = vi.spyOn(keyloClient, 'listPlatformAccounts').mockResolvedValue({
    items: [target],
    pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 },
  })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  root.render(
    <StrictMode>
      <QueryClientProvider client={keyloQueries}>
        <PlatformAccountsPage />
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
  return { list }
}

test('全局账号详情按需读取并支持键盘关闭', async () => {
  initialize()
  const read = vi
    .spyOn(keyloClient, 'getPlatformAccount')
    .mockResolvedValue({ data: account, etag })
  const trigger = page.getByRole('button', { name: '查看账号详情 alice' })
  await expect.element(trigger).toBeVisible()
  expect(read).not.toHaveBeenCalled()
  trigger.element().focus()
  await userEvent.keyboard('{Enter}')
  await expect.element(page.getByRole('dialog', { name: '账号详情' })).toBeVisible()
  await expect.element(page.getByText('user-1', { exact: true })).toBeVisible()
  expect(read).toHaveBeenCalledTimes(1)
  await userEvent.keyboard('{Escape}')
  await expect.element(page.getByRole('dialog')).not.toBeInTheDocument()
  await expect.element(trigger).toHaveFocus()
})

test('停用需确认目标和会话后果，关闭后重新打开不保留确认', async () => {
  initialize(true)
  vi.spyOn(keyloClient, 'getPlatformAccount').mockResolvedValue({ data: account, etag })
  const write = vi.spyOn(keyloClient, 'replacePlatformAccountStatus').mockResolvedValue({
    data: { ...account, status: 'disabled' },
    etag: `"${'b'.repeat(64)}"`,
  })
  const trigger = page.getByRole('button', { name: '查看账号详情 alice' })
  await trigger.click()
  await page.getByRole('button', { name: '停用账号' }).click()
  await expect.element(page.getByText(/停用后将注销/)).toBeVisible()
  await expect.element(page.getByRole('button', { name: '取消' })).toHaveFocus()
  expect(write).not.toHaveBeenCalled()
  await page.getByRole('button', { name: '取消' }).click()
  await expect.element(page.getByRole('button', { name: '确认停用' })).not.toBeInTheDocument()
  await expect.element(page.getByRole('button', { name: '停用账号' })).toHaveFocus()
  await userEvent.keyboard('{Escape}')
  await trigger.click()
  await expect.element(page.getByRole('button', { name: '确认停用' })).not.toBeInTheDocument()
  await page.getByRole('button', { name: '停用账号' }).click()
  await page.getByRole('button', { name: '确认停用' }).click()
  await expect.poll(() => write.mock.calls.length).toBe(1)
  expect(write.mock.calls[0]?.slice(0, 3)).toEqual(['user-1', { status: 'disabled' }, etag])
})

test('读权限不足或当前账号不能停用时不显示停用入口', async () => {
  initialize(true, { ...account, id: 'admin' })
  vi.spyOn(keyloClient, 'getPlatformAccount').mockResolvedValue({
    data: { ...account, id: 'admin' },
    etag,
  })
  await page.getByRole('button', { name: '查看账号详情 alice' }).click()
  await expect.element(page.getByText('admin', { exact: true })).toBeVisible()
  await expect.element(page.getByRole('button', { name: '停用账号' })).not.toBeInTheDocument()
})

test('只有读取权限时显示只读详情', async () => {
  initialize()
  vi.spyOn(keyloClient, 'getPlatformAccount').mockResolvedValue({ data: account, etag })
  await page.getByRole('button', { name: '查看账号详情 alice' }).click()
  await expect.element(page.getByText('user-1', { exact: true })).toBeVisible()
  await expect.element(page.getByRole('button', { name: '停用账号' })).not.toBeInTheDocument()
})

test('启用已停用账号须确认并使用详情版本', async () => {
  const disabled: PlatformAccount = { ...account, status: 'disabled' }
  initialize(true, disabled)
  vi.spyOn(keyloClient, 'getPlatformAccount').mockResolvedValue({ data: disabled, etag })
  const write = vi.spyOn(keyloClient, 'replacePlatformAccountStatus').mockResolvedValue({
    data: account,
    etag: `"${'b'.repeat(64)}"`,
  })
  await page.getByRole('button', { name: '查看账号详情 alice' }).click()
  await page.getByRole('button', { name: '启用账号' }).click()
  expect(write).not.toHaveBeenCalled()
  await page.getByRole('button', { name: '确认启用' }).click()
  await expect.poll(() => write.mock.calls.length).toBe(1)
  expect(write.mock.calls[0]?.slice(0, 3)).toEqual(['user-1', { status: 'active' }, etag])
})

test('版本冲突刷新详情并要求重新确认', async () => {
  initialize(true)
  const latest = `"${'b'.repeat(64)}"`
  const read = vi
    .spyOn(keyloClient, 'getPlatformAccount')
    .mockResolvedValueOnce({ data: account, etag })
    .mockResolvedValue({ data: account, etag: latest })
  const write = vi
    .spyOn(keyloClient, 'replacePlatformAccountStatus')
    .mockResolvedValue({ data: { ...account, status: 'disabled' }, etag: latest })
    .mockRejectedValueOnce(
      new KeyloError(412, { code: 'version_conflict', message: '', request_id: '' }),
    )
  await page.getByRole('button', { name: '查看账号详情 alice' }).click()
  await page.getByRole('button', { name: '停用账号' }).click()
  await page.getByRole('button', { name: '确认停用' }).click()
  await expect.element(page.getByText('记录已变化。请核对最新内容后重新确认。')).toBeVisible()
  await expect.poll(() => read.mock.calls.length).toBeGreaterThan(1)
  await expect.element(page.getByRole('button', { name: '确认停用' })).not.toBeInTheDocument()
  await page.getByRole('button', { name: '停用账号' }).click()
  await page.getByRole('button', { name: '确认停用' }).click()
  await expect.poll(() => write.mock.calls.length).toBe(2)
  expect(write.mock.calls[1]?.[2]).toBe(latest)
})

test('详情不存在时可以刷新当前列表', async () => {
  const { list } = initialize()
  vi.spyOn(keyloClient, 'getPlatformAccount').mockRejectedValue(
    new KeyloError(404, { code: 'not_found', message: '', request_id: '' }),
  )
  await page.getByRole('button', { name: '查看账号详情 alice' }).click()
  await expect.element(page.getByRole('button', { name: '刷新账号列表' })).toBeVisible()
  await page.getByRole('button', { name: '刷新账号列表' }).click()
  await expect.element(page.getByRole('dialog')).not.toBeInTheDocument()
  await expect.poll(() => list.mock.calls.length).toBeGreaterThan(1)
})

test('搜索、筛选和重置使用平台列表参数', async () => {
  const { list } = initialize()
  await expect.element(page.getByRole('button', { name: '查看账号详情 alice' })).toBeVisible()
  await page.getByRole('textbox', { name: '搜索账号' }).fill('alice')
  await userEvent.keyboard('{Enter}')
  await expect.poll(() => list.mock.calls.at(-1)?.[0]).toMatchObject({ page: 1, q: 'alice' })
  await page.getByRole('combobox', { name: '账号状态' }).selectOptions('disabled')
  await expect
    .poll(() => list.mock.calls.at(-1)?.[0])
    .toMatchObject({
      page: 1,
      q: 'alice',
      status: 'disabled',
    })
  await page.getByRole('textbox', { name: '搜索账号' }).fill('bob')
  await page.getByRole('combobox', { name: '账号类别' }).selectOptions('external_customer')
  await expect
    .poll(() => list.mock.calls.at(-1)?.[0])
    .toMatchObject({
      page: 1,
      q: 'bob',
      status: 'disabled',
      user_class: 'external_customer',
    })
  await page.getByRole('button', { name: '重置筛选' }).click()
  await expect.poll(() => list.mock.calls.at(-1)?.[0]).toEqual({ page: 1, page_size: 20 })
})
