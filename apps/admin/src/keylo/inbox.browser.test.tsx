import '@/styles/index.css'

import { QueryClientProvider } from '@tanstack/react-query'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page } from 'vitest/browser'

import { KeyloError, keyloClient } from './client'
import { InboxPage } from './inbox'
import type { InboxMessage } from './inbox-contracts'
import { keyloQueries, useKeylo } from './store'

const etag = `"${'a'.repeat(64)}"`
const message: InboxMessage = {
  id: 'receipt-1',
  scope: 'organization',
  title: '测试公告',
  published_at: '2026-12-01T00:00:00Z',
  read_at: null,
  starred: false,
}
const session = {
  user: { id: 'user-1', name: 'alice' },
  organizations: [{ id: 'org-1', name: '组织一' }],
  active_organization_id: 'org-1',
  permissions: [],
  platform_permissions: [],
  csrf_token: 'csrf',
}

function mount() {
  const previous = useKeylo.getState()
  keyloQueries.clear()
  useKeylo.setState({
    session,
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
      csrf_token: 'csrf',
    },
    scopeVersion: 1,
    transitioning: false,
    logoutUncertain: false,
    organizationUncertain: false,
    deniedPaths: [],
  })
  let current = message
  const list = vi.spyOn(keyloClient, 'listInboxMessages').mockImplementation(async (params) => ({
    items: [current],
    pagination: { page: params.page, page_size: 20, total: 1, total_pages: 1 },
    unread_count: current.read_at ? 0 : 1,
  }))
  const detail = vi.spyOn(keyloClient, 'getInboxMessage').mockImplementation(async () => ({
    data: { ...current, body: '正文内容' },
    etag,
  }))
  const write = vi
    .spyOn(keyloClient, 'replaceInboxMessageState')
    .mockImplementation(async (id, input) => {
      current = {
        ...current,
        read_at: input.read ? '2026-12-02T00:00:00Z' : null,
        starred: input.starred,
      }
      return { data: { id, read_at: current.read_at, starred: current.starred }, etag }
    })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  root.render(
    <QueryClientProvider client={keyloQueries}>
      <InboxPage />
    </QueryClientProvider>,
  )
  onTestFinished(() => {
    root.unmount()
    host.remove()
    keyloQueries.clear()
    useKeylo.setState(previous, true)
    vi.restoreAllMocks()
  })
  return { list, detail, write }
}

test('筛选有名称，打开不改变状态，已读和星标分别显式保存', async () => {
  const { list, detail, write } = mount()
  await expect.element(page.getByText('未读消息 1')).toBeVisible()
  await expect.element(page.getByRole('combobox', { name: '阅读状态' })).toBeVisible()
  await expect.element(page.getByRole('combobox', { name: '消息范围' })).toBeVisible()
  await expect.element(page.getByRole('combobox', { name: '星标状态' })).toBeVisible()
  await page.getByRole('combobox', { name: '阅读状态' }).selectOptions('unread')
  await expect.poll(() => list.mock.calls.at(-1)?.[0].status).toBe('unread')
  await page.getByRole('button', { name: '查看消息 测试公告' }).click()
  const drawer = page.getByRole('dialog', { name: '消息详情' })
  await expect.element(drawer.getByText('正文内容')).toBeVisible()
  expect(detail).toHaveBeenCalled()
  expect(write).not.toHaveBeenCalled()
  await drawer.getByRole('button', { name: '标为已读' }).click()
  await expect.element(drawer.getByRole('button', { name: '标为未读' })).toBeVisible()
  expect(write.mock.calls[0]?.slice(0, 3)).toEqual([
    'receipt-1',
    { read: true, starred: false },
    etag,
  ])
  await drawer.getByRole('button', { name: '添加星标' }).click()
  await expect.element(drawer.getByRole('button', { name: '取消星标' })).toBeVisible()
  expect(write.mock.calls[1]?.slice(0, 3)).toEqual([
    'receipt-1',
    { read: true, starred: true },
    etag,
  ])
})

test('关键词搜索保留筛选条件并重置分页，拒绝无效输入', async () => {
  const { list } = mount()
  list.mockImplementation(async (params) => ({
    items: [message],
    pagination: { page: params.page, page_size: 20, total: 21, total_pages: 2 },
    unread_count: 21,
  }))

  await expect.element(page.getByRole('button', { name: '下一页' })).toBeEnabled()
  await page.getByRole('button', { name: '下一页' }).click()
  await expect.poll(() => list.mock.calls.at(-1)?.[0].page).toBe(2)

  await page.getByRole('combobox', { name: '阅读状态' }).selectOptions('unread')
  await expect.poll(() => list.mock.calls.at(-1)?.[0].page).toBe(1)
  await page.getByRole('combobox', { name: '消息范围' }).selectOptions('organization')
  await page.getByRole('combobox', { name: '星标状态' }).selectOptions('false')

  await page.getByRole('textbox', { name: '搜索消息' }).fill('  维护通知  ')
  await page.getByRole('button', { name: '搜索消息' }).click()
  await expect
    .poll(() => list.mock.calls.at(-1)?.[0])
    .toMatchObject({
      q: '维护通知',
      status: 'unread',
      scope: 'organization',
      starred: false,
      page: 1,
    })

  const callCount = list.mock.calls.length
  await page.getByRole('textbox', { name: '搜索消息' }).fill('x'.repeat(101))
  await page.getByRole('button', { name: '搜索消息' }).click()
  await expect.element(page.getByRole('alert')).toBeVisible()
  expect(list).toHaveBeenCalledTimes(callCount)
})

test('末页记录从筛选中消失后自动回到有效页', async () => {
  const { list } = mount()
  let removed = false
  list.mockImplementation(async (params) => {
    const total = removed ? 20 : 21
    return {
      items: removed && params.page === 2 ? [] : [message],
      pagination: { page: params.page, page_size: 20, total, total_pages: removed ? 1 : 2 },
      unread_count: total,
    }
  })
  await expect.element(page.getByRole('button', { name: '查看消息 测试公告' })).toBeVisible()
  await page.getByRole('combobox', { name: '阅读状态' }).selectOptions('unread')
  await page.getByRole('button', { name: '下一页' }).click()
  await expect.poll(() => list.mock.calls.at(-1)?.[0].page).toBe(2)
  await page.getByRole('button', { name: '查看消息 测试公告' }).click()
  const drawer = page.getByRole('dialog', { name: '消息详情' })
  await expect.element(drawer.getByText('正文内容')).toBeVisible()
  removed = true
  await drawer.getByRole('button', { name: '标为已读' }).click()
  await expect.poll(() => list.mock.calls.at(-1)?.[0].page).toBe(1)
  await expect.element(page.getByText('第 1 / 1 页')).toBeVisible()
})

test('撤回后清除详情和旧未读数，重新加载列表', async () => {
  const { detail, list } = mount()
  await page.getByRole('button', { name: '查看消息 测试公告' }).click()
  const drawer = page.getByRole('dialog', { name: '消息详情' })
  await expect.element(drawer.getByText('正文内容')).toBeVisible()
  detail.mockRejectedValueOnce(
    new KeyloError(404, { code: 'not_found', message: '', request_id: 'r1' }),
  )
  list.mockResolvedValue({
    items: [],
    pagination: { page: 1, page_size: 20, total: 0, total_pages: 0 },
    unread_count: 0,
  })
  await drawer.getByRole('button', { name: '刷新消息详情' }).click()
  await expect.element(drawer).not.toBeInTheDocument()
  await expect.element(page.getByText('消息已不可见，请刷新列表。')).toBeVisible()
  await expect.element(page.getByText('未读消息 0')).toBeVisible()
})

test('版本冲突只在明确核对后读取详情，不自动重发', async () => {
  const { detail, write } = mount()
  write.mockRejectedValueOnce(
    new KeyloError(412, { code: 'version_conflict', message: '', request_id: 'r1' }),
  )
  await page.getByRole('button', { name: '查看消息 测试公告' }).click()
  const drawer = page.getByRole('dialog', { name: '消息详情' })
  await drawer.getByRole('button', { name: '标为已读' }).click()
  await expect.element(drawer.getByRole('button', { name: '重新核对' })).toBeVisible()
  expect(detail).toHaveBeenCalledTimes(1)
  await drawer.getByRole('button', { name: '重新核对' }).click()
  await expect.element(drawer.getByRole('button', { name: '标为已读' })).toBeVisible()
  expect(detail).toHaveBeenCalledTimes(2)
  expect(write).toHaveBeenCalledTimes(1)
})

test('组织切换时立即清除旧抽屉和未读数', async () => {
  const { list } = mount()
  await page.getByRole('button', { name: '查看消息 测试公告' }).click()
  await expect.element(page.getByText('正文内容')).toBeVisible()
  list.mockImplementation(() => new Promise(() => {}))
  useKeylo.getState().beginTransition()
  await expect.element(page.getByText('正文内容')).not.toBeInTheDocument()
  await expect.element(page.getByText('未读消息 1')).not.toBeInTheDocument()
})

test('写入结果未知时仅查询原回执，禁止再次提交', async () => {
  const { write } = mount()
  write.mockRejectedValueOnce(
    new KeyloError(503, { code: 'unavailable', message: '', request_id: 'r1' }),
  )
  const receipt = vi
    .spyOn(keyloClient, 'getOperation')
    .mockRejectedValueOnce(
      new KeyloError(404, { code: 'not_found', message: '', request_id: 'r2' }),
    )
    .mockImplementation(async (operation_id) => ({
      operation_id,
      status: 'completed',
      resource_id: 'receipt-1',
      audit_event_id: 'event-1',
    }))
  await page.getByRole('button', { name: '查看消息 测试公告' }).click()
  const drawer = page.getByRole('dialog', { name: '消息详情' })
  await drawer.getByRole('button', { name: '标为已读' }).click()
  await expect.element(drawer.getByRole('button', { name: '标为已读' })).toBeDisabled()
  await drawer.getByRole('button', { name: '查询结果' }).click()
  await expect.element(drawer.getByRole('button', { name: '标为已读' })).toBeEnabled()
  expect(write).toHaveBeenCalledTimes(1)
  expect(receipt).toHaveBeenCalledTimes(2)
  expect(receipt.mock.calls[0]?.[0]).toBe(receipt.mock.calls[1]?.[0])
})

test('详情限流遵守重试时间，权限撤销后隐藏收件内容', async () => {
  const { detail } = mount()
  await page.getByRole('button', { name: '查看消息 测试公告' }).click()
  const drawer = page.getByRole('dialog', { name: '消息详情' })
  await expect.element(drawer.getByText('正文内容')).toBeVisible()
  detail.mockRejectedValueOnce(
    new KeyloError(429, { code: 'rate_limited', message: '', request_id: 'r1' }, 1),
  )
  await drawer.getByRole('button', { name: '刷新消息详情' }).click()
  await expect.element(drawer.getByRole('button', { name: '重试' })).toBeDisabled()
  useKeylo.getState().denyPath('/inbox')
  await expect.element(page.getByText('正文内容')).not.toBeInTheDocument()
  await expect.element(page.getByText('未读消息 1')).not.toBeInTheDocument()
})
