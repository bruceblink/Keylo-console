import '@/styles/index.css'

import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { KeyloError, keyloClient } from './client'
import { PersonalProfileCard } from './personal-profile'
import type { PersonalProfile } from './profile-contracts'
import { keyloQueries, useKeylo } from './store'

const etag = `"${'a'.repeat(64)}"`
const nextEtag = `"${'b'.repeat(64)}"`
const initial: PersonalProfile = {
  user_id: 'user-1',
  username: 'alice',
  display_name: 'Alice',
  email_verified: true,
  totp_enabled: true,
  passkey_enabled: false,
  created_at: '2026-12-01T00:00:00Z',
}

function mount() {
  const previous = useKeylo.getState()
  keyloQueries.clear()
  const session = {
    user: { id: 'user-1', name: 'alice', display_name: 'Alice' },
    organizations: [],
    permissions: [],
    platform_permissions: [],
    csrf_token: 'test',
  }
  useKeylo.setState({
    session,
    scopeVersion: 1,
    transitioning: false,
    logoutUncertain: false,
    organizationUncertain: false,
    deniedPaths: [],
  })
  let data = initial
  let version = etag
  const read = vi
    .spyOn(keyloClient, 'getMyProfile')
    .mockImplementation(async () => ({ data, etag: version }))
  const write = vi.spyOn(keyloClient, 'replaceMyProfile').mockImplementation(async (_id, input) => {
    data = { ...data, display_name: input.display_name }
    version = nextEtag
    return { data: { user_id: 'user-1' }, etag: version }
  })
  const refresh = vi.spyOn(keyloClient, 'session').mockImplementation(async () => ({
    ...session,
    user: {
      id: 'user-1',
      name: 'alice',
      ...(data.display_name ? { display_name: data.display_name } : {}),
    },
  }))
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  root.render(
    <StrictMode>
      <QueryClientProvider client={keyloQueries}>
        <PersonalProfileCard key="user-1" userId="user-1" locked={false} />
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
  return {
    read,
    write,
    refresh,
    setLatest: (value: PersonalProfile) => {
      data = value
      version = nextEtag
    },
  }
}

test('个人资料展示安全状态并保存显示名称', async () => {
  const { write, refresh } = mount()
  await expect.element(page.getByText('alice', { exact: true })).toBeVisible()
  await expect.element(page.getByText('已验证', { exact: true })).toBeVisible()
  await expect.element(page.getByText('未启用', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '编辑显示名称' }).click()
  const dialog = page.getByRole('dialog', { name: '编辑显示名称' })
  const name = dialog.getByRole('textbox', { name: '显示名称' })
  await name.click()
  await expect.element(name).toHaveFocus()
  await userEvent.keyboard('{Tab}')
  await expect.element(dialog.getByRole('button', { name: '取消' })).toHaveFocus()
  await name.fill('  Alice Smith  ')
  await dialog.getByRole('button', { name: '保存显示名称' }).click()
  await expect.element(dialog).not.toBeInTheDocument()
  await expect.element(page.getByText('Alice Smith', { exact: true })).toBeVisible()
  expect(write).toHaveBeenCalledWith(
    'user-1',
    { display_name: 'Alice Smith' },
    etag,
    expect.any(String),
    undefined,
  )
  expect(refresh).toHaveBeenCalledTimes(1)
})

test('恢复默认先展示现有名称并确认', async () => {
  const { write } = mount()
  await page.getByRole('button', { name: '恢复默认' }).click()
  const dialog = page.getByRole('dialog', { name: '恢复默认显示名称' })
  await expect.element(dialog.getByText('Alice', { exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: '取消' }).click()
  expect(write).not.toHaveBeenCalled()
  await page.getByRole('button', { name: '恢复默认' }).click()
  await dialog.getByRole('button', { name: '确认恢复' }).click()
  await expect.element(page.getByText('使用登录用户名', { exact: true })).toBeVisible()
  expect(write).toHaveBeenCalledWith(
    'user-1',
    { display_name: null },
    etag,
    expect.any(String),
    undefined,
  )
})

test('版本冲突后核对最新名称并要求重新填写', async () => {
  const { write, setLatest } = mount()
  write.mockRejectedValueOnce(
    new KeyloError(412, { code: 'version_conflict', message: '', request_id: 'req' }),
  )
  await page.getByRole('button', { name: '编辑显示名称' }).click()
  const dialog = page.getByRole('dialog', { name: '编辑显示名称' })
  const name = dialog.getByRole('textbox', { name: '显示名称' })
  await name.fill('Draft')
  await dialog.getByRole('button', { name: '保存显示名称' }).click()
  await expect.element(dialog.getByText('资料已变化，请重新核对后保存。')).toBeVisible()
  setLatest({ ...initial, display_name: 'Remote' })
  await dialog.getByRole('button', { name: '重新核对' }).click()
  await expect.element(name).toHaveValue('Remote')
  await expect.element(dialog.getByText('已载入最新资料，请重新填写需要修改的名称。')).toBeVisible()
  expect(write).toHaveBeenCalledTimes(1)
  await name.fill('New')
  await dialog.getByRole('button', { name: '保存显示名称' }).click()
  await expect.element(dialog).not.toBeInTheDocument()
  expect(write.mock.calls[1]?.slice(0, 3)).toEqual(['user-1', { display_name: 'New' }, nextEtag])
})

test('恢复冲突后已恢复默认时禁止再次提交', async () => {
  const { write, setLatest } = mount()
  write.mockRejectedValueOnce(
    new KeyloError(412, { code: 'version_conflict', message: '', request_id: 'req' }),
  )
  await page.getByRole('button', { name: '恢复默认' }).click()
  const dialog = page.getByRole('dialog', { name: '恢复默认显示名称' })
  await dialog.getByRole('button', { name: '确认恢复' }).click()
  await expect.element(dialog.getByText('资料已变化，请重新核对后保存。')).toBeVisible()
  setLatest({ ...initial, display_name: null })
  await dialog.getByRole('button', { name: '重新核对' }).click()
  await expect.element(dialog.getByRole('button', { name: '确认恢复' })).toBeDisabled()
  await userEvent.keyboard('{Escape}')
  expect(write).toHaveBeenCalledTimes(1)
})

test('未知写入只查询原回执', async () => {
  const { write } = mount()
  write.mockRejectedValueOnce(
    new KeyloError(503, { code: 'unavailable', message: '', request_id: 'req' }),
  )
  const receipt = vi
    .spyOn(keyloClient, 'getOperation')
    .mockImplementation(async (operation_id) => ({
      operation_id,
      status: 'completed',
      resource_id: 'user-1',
      audit_event_id: 'event-1',
    }))
  await page.getByRole('button', { name: '编辑显示名称' }).click()
  const dialog = page.getByRole('dialog', { name: '编辑显示名称' })
  await dialog.getByRole('textbox', { name: '显示名称' }).fill('Updated')
  await dialog.getByRole('button', { name: '保存显示名称' }).click()
  await expect.element(dialog).not.toBeInTheDocument()
  expect(write).toHaveBeenCalledTimes(1)
  expect(receipt).toHaveBeenCalledTimes(1)
})
