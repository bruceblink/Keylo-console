import '@/styles/index.css'

import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { KeyloError, keyloClient } from './client'
import { type Session } from './contracts'
import { FilesPage } from './files'
import { keyloQueries, useKeylo } from './store'

const org = 'org-first'
const first = {
  id: '00000000-0000-4000-8000-000000000001',
  name: '第一份.csv',
  media_type: 'text/csv' as const,
  size_bytes: 4,
  status: 'ready' as const,
  created_at: '2026-12-26T12:00:00Z',
}
const second = { ...first, id: '00000000-0000-4000-8000-000000000002', name: '第二份.csv' }
const etag = `"${'a'.repeat(64)}"`
const nextEtag = `"${'b'.repeat(64)}"`
const session: Session = {
  user: { id: 'admin', name: 'Admin' },
  organizations: [{ id: org, name: '测试组织' }],
  active_organization_id: org,
  permissions: ['organization.files.read', 'organization.files.delete'],
  platform_permissions: [],
  csrf_token: 'test',
}

function failure(status: number, code: string) {
  return new KeyloError(status, { code, message: '', request_id: 'request' })
}

function mount(permissions = session.permissions) {
  const previous = useKeylo.getState()
  const url = window.location.href
  window.history.replaceState(null, '', '/organization/files')
  keyloQueries.clear()
  useKeylo.setState({
    bootstrap: {
      installation: 'ready',
      mode: 'standalone-admin',
      site_name: 'Keylo',
      public_url: null,
      mfa_setup_available: true,
      mfa_setup_required: false,
      modules: ['organization-management', 'resources'],
      login_methods: ['password'],
      api_version: '1',
      csrf_token: 'test',
    },
    session: { ...session, permissions },
    scopeVersion: 1,
    deniedPaths: [],
    transitioning: false,
    logoutUncertain: false,
    organizationUncertain: false,
  })
  let files = [first, second]
  const list = vi.spyOn(keyloClient, 'listOrganizationFiles').mockImplementation(async () => ({
    items: files,
    pagination: { page: 1, page_size: 20, total: files.length, total_pages: files.length ? 1 : 0 },
  }))
  const read = vi.spyOn(keyloClient, 'getOrganizationFile').mockImplementation(async (_, id) => {
    const data = files.find((file) => file.id === id)
    if (!data) {
      throw failure(404, 'not_found')
    }
    return { data, etag }
  })
  const write = vi
    .spyOn(keyloClient, 'deleteOrganizationFile')
    .mockImplementation(async (_, id) => {
      files = files.filter((file) => file.id !== id)
      return { id, deleted: true }
    })
  vi.spyOn(keyloClient, 'session').mockResolvedValue({ ...session, permissions })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  root.render(
    <StrictMode>
      <QueryClientProvider client={keyloQueries}>
        <FilesPage scope={{ type: 'organization', organizationId: org }} />
      </QueryClientProvider>
    </StrictMode>,
  )
  onTestFinished(() => {
    root.unmount()
    host.remove()
    keyloQueries.clear()
    useKeylo.setState(previous, true)
    window.history.replaceState(null, '', url)
    vi.restoreAllMocks()
  })
  return { list, read, write }
}

async function openFile(index = 0) {
  await page.getByRole('button', { name: '查看详情' }).nth(index).click()
  return page.getByRole('dialog', { name: '文件' })
}

async function requestDelete() {
  await page.getByRole('dialog', { name: '文件' }).getByRole('button', { name: '删除文件' }).click()
  return page.getByRole('dialog', { name: '删除文件' })
}

test('只有明确删除权限才显示删除操作', async () => {
  mount(['organization.files.read', 'organization.files.write', 'organization.files.download'])
  const detail = await openFile()
  await expect.element(detail.getByRole('button', { name: '下载' })).toBeVisible()
  await expect.element(detail.getByRole('button', { name: '删除文件' })).not.toBeInTheDocument()
})

test('确认前可以取消，确认后删除并刷新列表', async () => {
  const { write } = mount()
  await openFile()
  let dialog = await requestDelete()
  await expect.element(dialog.getByText(first.name)).toBeVisible()
  await dialog.getByRole('button', { name: '取消' }).click()
  expect(write).not.toHaveBeenCalled()
  dialog = await requestDelete()
  await dialog.getByRole('button', { name: '确认删除' }).click()
  await expect.poll(() => write.mock.calls.length).toBe(1)
  expect(write.mock.calls[0]?.slice(0, 3)).toEqual([org, first.id, etag])
  await expect.element(page.getByText('变更已完成。')).toBeVisible()
  const operation = write.mock.calls[0]![3]
  await expect.element(page.getByText(new RegExp(operation))).toBeVisible()
  await expect.element(page.getByText(first.name)).not.toBeInTheDocument()
})

test('关联任务阻止删除并保留文件身份', async () => {
  const { write } = mount()
  write.mockRejectedValueOnce(failure(409, 'file_in_use'))
  await openFile()
  const dialog = await requestDelete()
  await dialog.getByRole('button', { name: '确认删除' }).click()
  await expect.element(dialog.getByText('文件被字典导入任务引用，无法删除。')).toBeVisible()
  await expect.element(dialog.getByText(first.name)).toBeVisible()
  await dialog.getByRole('button', { name: '取消' }).click()
  expect(write).toHaveBeenCalledTimes(1)
})

test('删除末页唯一文件后返回上一页', async () => {
  const { list, write } = mount()
  const previous = Array.from({ length: 20 }, (_, index) => ({
    ...first,
    id: `00000000-0000-4000-8000-${(index + 10).toString().padStart(12, '0')}`,
    name: `文件 ${index + 1}.csv`,
  }))
  let deleted = false
  list.mockImplementation(async (_, params) => ({
    items: params.page === 2 ? (deleted ? [] : [first]) : previous,
    pagination: {
      page: params.page ?? 1,
      page_size: 20,
      total: deleted ? 20 : 21,
      total_pages: deleted ? 1 : 2,
    },
  }))
  write.mockImplementation(async (_, id) => {
    deleted = true
    return { id, deleted: true }
  })
  await page.getByRole('button', { name: '下一页' }).click()
  await expect.element(page.getByText(first.name)).toBeVisible()
  await openFile()
  const dialog = await requestDelete()
  await dialog.getByRole('button', { name: '确认删除' }).click()
  await expect.element(page.getByText(previous[0]!.name)).toBeVisible()
  await expect.poll(() => list.mock.calls.at(-1)?.[1].page).toBe(1)
})

test('版本冲突重新读取后必须再次确认', async () => {
  const { read, write } = mount()
  write.mockRejectedValueOnce(failure(412, 'version_conflict'))
  await openFile()
  const dialog = await requestDelete()
  read.mockResolvedValue({ data: { ...first, name: '更新.csv' }, etag: nextEtag })
  await dialog.getByRole('button', { name: '确认删除' }).click()
  await expect
    .element(page.getByRole('dialog', { name: '文件' }).getByText('更新.csv'))
    .toBeVisible()
  expect(write).toHaveBeenCalledTimes(1)
  const renewed = await requestDelete()
  await renewed.getByRole('button', { name: '确认删除' }).click()
  await expect.poll(() => write.mock.calls.length).toBe(2)
  expect(write.mock.calls[1]?.slice(0, 3)).toEqual([org, first.id, nextEtag])
})

test('恢复删除回执时保留另一个文件的详情', async () => {
  const { write } = mount()
  write.mockRejectedValueOnce(failure(503, 'unavailable'))
  const receipt = vi
    .spyOn(keyloClient, 'getOperation')
    .mockRejectedValueOnce(failure(404, 'not_found'))
  await openFile()
  const dialog = await requestDelete()
  await dialog.getByRole('button', { name: '确认删除' }).click()
  await expect.element(dialog.getByRole('button', { name: '查询结果' })).toBeVisible()
  await dialog.getByRole('button', { name: '取消' }).click()
  await userEvent.keyboard('{Escape}')
  const other = await openFile(1)
  await expect.element(other.getByText(second.name)).toBeVisible()
  receipt.mockImplementation(async (id) => ({
    operation_id: id,
    status: 'completed',
    resource_id: first.id,
    audit_event_id: 'audit',
  }))
  await other.getByRole('button', { name: '查询结果' }).click()
  await expect.element(other.getByText(second.name)).toBeVisible()
  expect(write).toHaveBeenCalledTimes(1)
})
