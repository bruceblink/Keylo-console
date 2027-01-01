import '@/styles/index.css'

import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { KeyloError, keyloClient } from './client'
import type { Department } from './department-contracts'
import { DepartmentsPage } from './departments'
import { keyloQueries, useKeylo } from './store'

const org = 'org-first'
const etag = `"${'a'.repeat(64)}"`
const department: Department = {
  id: 'dept-1',
  code: 'ENG',
  name: '研发部',
  parent_id: null,
  parent_name: null,
  sort_order: 0,
  status: 'active',
  child_count: 1,
}
const permissions = ['organization.departments.read', 'organization.departments.write'] as const

test('320px 部门筛选和详情可用，键盘关闭返回入口', async () => {
  await page.viewport(320, 720)
  onTestFinished(() => page.viewport(1024, 720))
  mount(true)
  const search = page.getByRole('searchbox', { name: '搜索部门编码或名称' })
  await expect.element(search).toBeVisible()
  const status = page.getByRole('combobox', { name: '部门状态' })
  for (const control of [search, status]) {
    const rect = control.element().getBoundingClientRect()
    expect(rect.left).toBeGreaterThanOrEqual(0)
    expect(rect.right).toBeLessThanOrEqual(320)
    expect(rect.height).toBeGreaterThanOrEqual(36)
  }
  await status.selectOptions('active')
  const detail = page.getByRole('button', { name: '研发部' })
  await detail.click()
  await expect.element(page.getByRole('dialog', { name: '部门详情' })).toBeVisible()
  await userEvent.keyboard('{Escape}')
  await expect.element(detail).toHaveFocus()
})

test('部门空结果使用列表空态并可清除筛选', async () => {
  const { list } = mount(true)
  list.mockResolvedValue({
    items: [],
    pagination: { page: 1, page_size: 20, total: 0, total_pages: 0 },
  })
  await page.getByRole('searchbox', { name: '搜索部门编码或名称' }).fill('missing')
  await expect.element(page.getByText('没有符合条件的部门')).toBeVisible()
  await page.getByRole('button', { name: '重置筛选' }).click()
  await expect.element(page.getByRole('searchbox', { name: '搜索部门编码或名称' })).toHaveValue('')
  await expect.poll(() => list.mock.calls.at(-1)?.[1].q).toBeUndefined()
})

test('部门读取权限撤销后隐藏列表与已打开详情', async () => {
  mount()
  await page.getByRole('button', { name: '研发部' }).click()
  await expect.element(page.getByRole('dialog', { name: '部门详情' })).toBeVisible()
  const session = useKeylo.getState().session!
  useKeylo.setState({ session: { ...session, permissions: [] } })
  await expect.element(page.getByRole('dialog', { name: '部门详情' })).not.toBeInTheDocument()
  await expect.element(page.getByRole('button', { name: '研发部' })).not.toBeInTheDocument()
})

test('重置筛选清除搜索和部门状态', async () => {
  const { list } = mount(true)
  const search = page.getByRole('searchbox', { name: '搜索部门编码或名称' })
  const status = page.getByRole('combobox', { name: '部门状态' })
  await search.fill('ENG')
  await status.selectOptions('disabled')
  await page.getByRole('button', { name: '重置筛选' }).click()
  await expect.element(search).toHaveValue('')
  await expect.element(status).toHaveValue('')
  await expect.element(page.getByRole('button', { name: '重置筛选' })).not.toBeInTheDocument()
  await expect.poll(() => list.mock.calls.at(-1)?.[1].status).toBeUndefined()
})

function mount(readOnly = false) {
  const previous = useKeylo.getState()
  const url = window.location.href
  window.history.replaceState(null, '', '/organization/departments')
  keyloQueries.clear()
  useKeylo.setState({
    bootstrap: {
      installation: 'ready',
      mode: 'standalone-admin',
      site_name: 'Keylo',
      public_url: null,
      mfa_setup_available: true,
      mfa_setup_required: false,
      modules: ['organization-management'],
      login_methods: ['password'],
      api_version: '1',
      csrf_token: 'test',
    },
    session: {
      user: { id: 'admin', name: 'Admin' },
      organizations: [{ id: org, name: '测试组织' }],
      active_organization_id: org,
      permissions: readOnly ? [permissions[0]] : [...permissions],
      platform_permissions: [],
      csrf_token: 'test',
    },
    scopeVersion: 1,
    deniedPaths: [],
    transitioning: false,
    logoutUncertain: false,
    organizationUncertain: false,
  })
  vi.spyOn(keyloClient, 'session').mockResolvedValue(useKeylo.getState().session!)
  const list = vi.spyOn(keyloClient, 'listOrganizationDepartments').mockResolvedValue({
    items: [department],
    pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 },
  })
  const read = vi
    .spyOn(keyloClient, 'getOrganizationDepartment')
    .mockResolvedValue({ data: department, etag })
  const write = vi.spyOn(keyloClient, 'replaceOrganizationDepartmentStatus').mockResolvedValue({
    data: { ...department, status: 'disabled' },
    etag,
  })
  const create = vi
    .spyOn(keyloClient, 'createOrganizationDepartment')
    .mockResolvedValue({ data: department, etag })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  root.render(
    <StrictMode>
      <QueryClientProvider client={keyloQueries}>
        <DepartmentsPage organizationId={org} />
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
  return { list, read, write, create }
}

test('只读用户可查看层级和筛选，不能写入', async () => {
  const { list } = mount(true)
  await expect.element(page.getByRole('heading', { name: '组织部门' })).toBeVisible()
  await expect.element(page.getByRole('button', { name: '新建部门' })).not.toBeInTheDocument()
  await page.getByRole('button', { name: '研发部' }).click()
  const detail = page.getByRole('dialog', { name: '部门详情' })
  await expect.element(detail.getByText('ENG')).toBeVisible()
  await expect.element(detail.getByRole('button', { name: '编辑部门' })).not.toBeInTheDocument()
  await detail.getByRole('button', { name: '查看下级' }).click()
  await expect
    .poll(() => list.mock.calls.some(([, query]) => query.parent_id === department.id))
    .toBe(true)
  await page.getByRole('button', { name: '返回上级' }).click()
  await expect.element(page.getByRole('button', { name: '返回上级' })).not.toBeInTheDocument()
})

test('新建下级使用所选上级并要求确认', async () => {
  const { create } = mount()
  await page.getByRole('button', { name: '研发部' }).click()
  await page
    .getByRole('dialog', { name: '部门详情' })
    .getByRole('button', { name: '新建下级' })
    .click()
  const dialog = page.getByRole('dialog', { name: '新建部门' })
  await expect.element(dialog.getByText('研发部')).toBeVisible()
  await dialog.getByRole('textbox', { name: '部门编码' }).fill('QA')
  await dialog.getByRole('textbox', { name: '部门名称' }).fill('测试部')
  await dialog.getByRole('button', { name: '确认新建' }).click()
  await expect.poll(() => create.mock.calls.length).toBe(1)
  expect(create.mock.calls[0]?.slice(0, 2)).toEqual([
    org,
    { code: 'QA', name: '测试部', parent_id: department.id, sort_order: 0 },
  ])
})

test('启停冲突后重新读取并禁止重复操作', async () => {
  const { read, write } = mount()
  write.mockRejectedValueOnce(
    new KeyloError(412, { code: 'version_conflict', message: '', request_id: 'r1' }),
  )
  await page.getByRole('button', { name: '研发部' }).click()
  await page
    .getByRole('dialog', { name: '部门详情' })
    .getByRole('button', { name: '停用部门' })
    .click()
  const dialog = page.getByRole('dialog', { name: '停用部门' })
  await dialog.getByRole('button', { name: '确认停用' }).click()
  await expect.element(dialog.getByText('部门已变化。请重新读取并核对后保存。')).toBeVisible()
  read.mockResolvedValueOnce({ data: { ...department, status: 'disabled' }, etag })
  await dialog.getByRole('button', { name: '重新读取部门' }).click()
  await expect.element(dialog.getByText('部门已处于所选状态，无需再次提交。')).toBeVisible()
  await expect.element(dialog.getByRole('button', { name: '确认停用' })).toBeDisabled()
  await expect.element(dialog.getByRole('button', { name: '重新读取部门' })).not.toBeInTheDocument()
  expect(write).toHaveBeenCalledTimes(1)
  await userEvent.keyboard('{Escape}')
})

test('编辑冲突后重新载入最新字段，撤权后停止重试', async () => {
  const { read } = mount()
  const replace = vi
    .spyOn(keyloClient, 'replaceOrganizationDepartment')
    .mockRejectedValue(
      new KeyloError(412, { code: 'version_conflict', message: '', request_id: 'r1' }),
    )
  await page.getByRole('button', { name: '研发部' }).click()
  await page
    .getByRole('dialog', { name: '部门详情' })
    .getByRole('button', { name: '编辑部门' })
    .click()
  const dialog = page.getByRole('dialog', { name: '编辑部门' })
  await dialog.getByRole('textbox', { name: '部门名称' }).fill('本地草稿')
  await dialog.getByRole('button', { name: '保存部门' }).click()
  await expect.element(dialog.getByText('部门已变化。请重新读取并核对后保存。')).toBeVisible()
  read.mockRejectedValueOnce(
    new KeyloError(429, { code: 'rate_limited', message: '', request_id: 'r2' }, 1),
  )
  read.mockResolvedValueOnce({ data: { ...department, name: '远端名称' }, etag })
  await dialog.getByRole('button', { name: '重新读取部门' }).click()
  await expect.element(dialog.getByRole('button', { name: '重新读取部门' })).toBeEnabled()
  await dialog.getByRole('button', { name: '重新读取部门' }).click()
  await expect.element(dialog.getByRole('textbox', { name: '部门名称' })).toHaveValue('远端名称')
  await expect
    .element(dialog.getByText('已载入最新部门信息，请重新填写需要修改的内容。'))
    .toBeVisible()
  expect(replace).toHaveBeenCalledTimes(1)
  await dialog.getByRole('button', { name: '保存部门' }).click()
  await expect.element(dialog.getByText('部门已变化。请重新读取并核对后保存。')).toBeVisible()
  read.mockRejectedValueOnce(
    new KeyloError(403, { code: 'forbidden', message: '', request_id: 'r3' }),
  )
  await dialog.getByRole('button', { name: '重新读取部门' }).click()
  await expect.element(dialog.getByRole('button', { name: '重新读取部门' })).toBeDisabled()
  expect(replace).toHaveBeenCalledTimes(2)
})

test('有启用下级时停用失败显示部门层级提示', async () => {
  const { write } = mount()
  write.mockRejectedValueOnce(
    new KeyloError(409, { code: 'invalid_transition', message: '', request_id: 'r1' }),
  )
  await page.getByRole('button', { name: '研发部' }).click()
  await page
    .getByRole('dialog', { name: '部门详情' })
    .getByRole('button', { name: '停用部门' })
    .click()
  const dialog = page.getByRole('dialog', { name: '停用部门' })
  await dialog.getByRole('button', { name: '确认停用' }).click()
  await expect
    .element(dialog.getByText('当前部门层级或状态不允许此操作，请检查上级和下级部门。'))
    .toBeVisible()
  await expect.element(dialog.getByText(/当前公告状态/)).not.toBeInTheDocument()
  expect(write).toHaveBeenCalledTimes(1)
})

test('重复部门编码提示一次，修改编码后清除', async () => {
  const { create } = mount()
  create.mockRejectedValueOnce(
    new KeyloError(409, { code: 'conflict', message: '', request_id: 'r2' }),
  )
  await page.getByRole('button', { name: '新建部门' }).click()
  const dialog = page.getByRole('dialog', { name: '新建部门' })
  await dialog.getByRole('textbox', { name: '部门编码' }).fill('ENG')
  await dialog.getByRole('textbox', { name: '部门名称' }).fill('新部门')
  await dialog.getByRole('button', { name: '确认新建' }).click()
  await expect.element(dialog.getByText('部门编码已存在，请使用其他编码。')).toBeVisible()
  await dialog.getByRole('textbox', { name: '部门编码' }).fill('NEW')
  await expect.element(dialog.getByText('部门编码已存在，请使用其他编码。')).not.toBeInTheDocument()
  expect(create).toHaveBeenCalledTimes(1)
})

test.each([
  ['invalid_transition', '当前部门层级或状态不允许此操作，请检查上级和下级部门。'],
  ['conflict', '部门编码已存在，请使用其他编码。'],
])('写入结果未知后从失败回执显示部门专有提示 %s', async (code, message) => {
  const { create } = mount()
  create.mockRejectedValueOnce(new KeyloError(0, { code: 'timeout', message: '', request_id: '' }))
  const receipt = vi
    .spyOn(keyloClient, 'getOperation')
    .mockImplementation(async (operation_id) => ({
      operation_id,
      status: 'failed',
      error: { code, message: '', request_id: 'r3' },
    }))
  await page.getByRole('button', { name: '新建部门' }).click()
  const dialog = page.getByRole('dialog', { name: '新建部门' })
  await dialog.getByRole('textbox', { name: '部门编码' }).fill('QA')
  await dialog.getByRole('textbox', { name: '部门名称' }).fill('测试部')
  await dialog.getByRole('button', { name: '确认新建' }).click()
  await expect.element(dialog.getByText(message)).toBeVisible()
  await expect.element(dialog.getByText(/当前公告状态/)).not.toBeInTheDocument()
  expect(create).toHaveBeenCalledTimes(1)
  expect(receipt).toHaveBeenCalledTimes(1)
})
