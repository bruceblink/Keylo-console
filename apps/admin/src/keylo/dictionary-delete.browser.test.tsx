import '@/styles/index.css'

import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { KeyloError, keyloClient } from './client'
import { type Session } from './contracts'
import { DictionariesPage } from './dictionaries'
import { keyloQueries, useKeylo } from './store'

const org = 'org-first'
const first = { code: 'ticket_type', name: '工单类型', enabled: false, is_public: true, items: [] }
const second = { ...first, code: 'other_type', name: '其他类型' }
const enabled = { ...first, code: 'active_type', name: '启用类型', enabled: true }
const etag = `"${'a'.repeat(64)}"`
const nextEtag = `"${'b'.repeat(64)}"`
const session: Session = {
  user: { id: 'admin', name: 'Admin' },
  organizations: [{ id: org, name: '测试组织' }],
  active_organization_id: org,
  permissions: ['organization.dictionaries.read', 'organization.dictionaries.delete'],
  platform_permissions: ['platform.dictionaries.read', 'platform.dictionaries.delete'],
  csrf_token: 'test',
}

function failure(status: number, code: string) {
  return new KeyloError(status, { code, message: '', request_id: 'request' })
}

function mount(scope: 'platform' | 'organization', canDelete = true) {
  const previous = useKeylo.getState()
  const url = window.location.href
  window.history.replaceState(null, '', `/${scope}/dictionaries`)
  keyloQueries.clear()
  const current: Session = canDelete
    ? session
    : {
        ...session,
        permissions: ['organization.dictionaries.read', 'organization.dictionaries.write'],
        platform_permissions: ['platform.dictionaries.read', 'platform.dictionaries.write'],
      }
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
    session: current,
    scopeVersion: 1,
    deniedPaths: [],
    transitioning: false,
    logoutUncertain: false,
    organizationUncertain: false,
  })
  let dictionaries = [first, second, enabled]
  const list = async () => ({
    items: dictionaries,
    pagination: { page: 1, page_size: 20, total: dictionaries.length, total_pages: 1 },
  })
  const read = async (code: string) => {
    const data = dictionaries.find((item) => item.code === code)
    if (!data) {
      throw failure(404, 'not_found')
    }
    return { data, etag }
  }
  const remove = async (code: string) => {
    dictionaries = dictionaries.filter((item) => item.code !== code)
    return { code, deleted: true as const }
  }
  const listSpy =
    scope === 'platform'
      ? vi.spyOn(keyloClient, 'listPlatformDictionaries').mockImplementation(list)
      : vi.spyOn(keyloClient, 'listOrganizationDictionaries').mockImplementation(list)
  const readSpy =
    scope === 'platform'
      ? vi.spyOn(keyloClient, 'getPlatformDictionary').mockImplementation(read)
      : vi
          .spyOn(keyloClient, 'getOrganizationDictionary')
          .mockImplementation((_, code) => read(code))
  const write =
    scope === 'platform'
      ? vi.spyOn(keyloClient, 'deletePlatformDictionary').mockImplementation(remove)
      : vi
          .spyOn(keyloClient, 'deleteOrganizationDictionary')
          .mockImplementation((_, code) => remove(code))
  vi.spyOn(keyloClient, 'session').mockResolvedValue(current)
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  root.render(
    <StrictMode>
      <QueryClientProvider client={keyloQueries}>
        <DictionariesPage
          scope={
            scope === 'platform'
              ? { type: 'platform' }
              : { type: 'organization', organizationId: org }
          }
        />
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
  return { list: listSpy, read: readSpy, write }
}

async function detail(index = 0) {
  await page.getByRole('button', { name: '查看详情' }).nth(index).click()
  return page.getByRole('dialog', { name: '字典' })
}

async function requestDelete() {
  const dialog = page.getByRole('dialog', { name: '字典' })
  await dialog.getByRole('button', { name: '删除字典' }).click()
  return dialog
}

test.each(['platform', 'organization'] as const)(
  '%s 仅按删除权限显示，确认后刷新',
  async (scope) => {
    const { write, list } = mount(scope)
    await detail()
    const dialog = await requestDelete()
    await expect.element(dialog.getByText('ticket_type · 工单类型')).toBeVisible()
    await expect
      .element(dialog.getByText('删除后无法恢复，此编码在当前范围内不能再次使用。'))
      .toBeVisible()
    await dialog.getByRole('button', { name: '取消' }).click()
    expect(write).not.toHaveBeenCalled()
    await requestDelete()
    await dialog.getByRole('button', { name: '确认删除' }).click()
    await expect.poll(() => write.mock.calls.length).toBe(1)
    const args = write.mock.calls[0]!
    expect(args.slice(0, scope === 'platform' ? 2 : 3)).toEqual(
      scope === 'platform' ? [first.code, etag] : [org, first.code, etag],
    )
    await expect.element(page.getByText('变更已完成。')).toBeVisible()
    await expect.element(page.getByText(first.name)).not.toBeInTheDocument()
    await expect.poll(() => list.mock.calls.length).toBeGreaterThan(1)
  },
)

test.each(['platform', 'organization'] as const)('%s 写权限不能代替删除权限', async (scope) => {
  mount(scope, false)
  const dialog = await detail()
  await expect.element(dialog.getByRole('button', { name: '删除字典' })).not.toBeInTheDocument()
})

test('启用字典需要先停用', async () => {
  const { write } = mount('organization')
  const dialog = await detail(2)
  await expect.element(dialog.getByRole('button', { name: '删除字典' })).toBeDisabled()
  await expect.element(dialog.getByText('请先停用字典，再执行删除。')).toBeVisible()
  expect(write).not.toHaveBeenCalled()
})

test('关联任务阻止删除并保留确认信息', async () => {
  const { write } = mount('organization')
  write.mockRejectedValueOnce(failure(409, 'dictionary_in_use'))
  await detail()
  const dialog = await requestDelete()
  await dialog.getByRole('button', { name: '确认删除' }).click()
  await expect.element(dialog.getByText('字典被排队或运行中的任务引用，无法删除。')).toBeVisible()
  await expect.element(dialog.getByText('ticket_type · 工单类型')).toBeVisible()
  expect(write).toHaveBeenCalledTimes(1)
})

test('版本冲突重读后必须再次确认', async () => {
  const { read, write } = mount('platform')
  write.mockRejectedValueOnce(failure(412, 'version_conflict'))
  await detail()
  const dialog = await requestDelete()
  read.mockResolvedValue({ data: { ...first, name: '更新类型' }, etag: nextEtag })
  await dialog.getByRole('button', { name: '确认删除' }).click()
  await expect.element(dialog.getByText('ticket_type · 更新类型')).toBeVisible()
  expect(write).toHaveBeenCalledTimes(1)
  await requestDelete()
  await dialog.getByRole('button', { name: '确认删除' }).click()
  await expect.poll(() => write.mock.calls.length).toBe(2)
  expect(write.mock.calls[1]?.slice(0, 2)).toEqual([first.code, nextEtag])
})

test('恢复删除回执时保留后来打开的字典', async () => {
  const { write } = mount('organization')
  write.mockRejectedValueOnce(failure(503, 'unavailable'))
  const receipt = vi
    .spyOn(keyloClient, 'getOperation')
    .mockRejectedValueOnce(failure(404, 'not_found'))
  await detail()
  const dialog = await requestDelete()
  await dialog.getByRole('button', { name: '确认删除' }).click()
  await expect.element(dialog.getByRole('button', { name: '查询结果' })).toBeVisible()
  await dialog.getByRole('button', { name: '取消' }).click()
  await userEvent.keyboard('{Escape}')
  const other = await detail(1)
  receipt.mockImplementation(async (id) => ({
    operation_id: id,
    status: 'completed',
    resource_id: first.code,
    audit_event_id: 'audit',
  }))
  await other.getByRole('button', { name: '查询结果' }).click()
  await expect.element(other.getByText('other_type · 其他类型')).toBeVisible()
  expect(write).toHaveBeenCalledTimes(1)
})
