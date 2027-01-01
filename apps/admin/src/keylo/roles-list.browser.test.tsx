import '@/styles/index.css'

import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page } from 'vitest/browser'

import type { Role } from './contracts'
import { ListPanel } from './list-panel'
import { RolesList } from './roles-list'
import { useKeylo } from './store'

const role: Role = {
  id: 'role-1',
  name: '客户组织数据管理和审计角色 Customer data administrator',
  owner_organization_id: 'org-1',
  status: 'active',
  grantable: true,
  removable: true,
  permissions: [
    'organization.members.read',
    'organization.roles.read',
    'organization.audit.read',
    'organization.files.download',
  ],
}

test('宽屏角色权限列占据主要空间，表头居中且权限入口可用', async () => {
  const previous = useKeylo.getState()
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
      user: { id: 'user-1', name: '管理员' },
      organizations: [{ id: 'org-1', name: '组织' }],
      active_organization_id: 'org-1',
      permissions: ['organization.roles.write'],
      platform_permissions: [],
      csrf_token: 'test',
    },
    transitioning: false,
    logoutUncertain: false,
    organizationUncertain: false,
  })
  const host = document.createElement('div')
  host.style.width = '1480px'
  document.body.append(host)
  const root = createRoot(host)
  const open = vi.fn<(role: Role, trigger: HTMLButtonElement) => void>()
  const edit = vi.fn<(role: Role, trigger: HTMLButtonElement) => void>()
  root.render(
    <ListPanel>
      <RolesList
        roles={[role]}
        organizationId="org-1"
        mayEdit
        editBlocked={false}
        onOpen={open}
        onEdit={edit}
      />
    </ListPanel>,
  )
  onTestFinished(() => {
    root.unmount()
    host.remove()
    useKeylo.setState(previous, true)
  })

  const menu = page.getByRole('button', { name: /权限管理/ })
  await expect.element(menu).toBeVisible()
  const headers = Array.from(host.querySelectorAll('thead th'))
  expect(headers).toHaveLength(4)
  for (const header of headers) {
    expect(getComputedStyle(header).textAlign).toBe('center')
  }
  const tableWidth = host.querySelector('table')!.getBoundingClientRect().width
  expect(headers[0]!.getBoundingClientRect().width / tableWidth).toBeGreaterThan(0.15)
  expect(headers[1]!.getBoundingClientRect().width / tableWidth).toBeLessThan(0.13)
  expect(headers[2]!.getBoundingClientRect().width / tableWidth).toBeGreaterThan(0.4)
  expect(headers[2]!.getBoundingClientRect().width / tableWidth).toBeLessThan(0.72)
  expect(headers[3]!.getBoundingClientRect().width / tableWidth).toBeLessThan(0.24)
  const editButton = page.getByRole('button', { name: '编辑权限' })
  await expect.element(editButton).toBeVisible()
  const editRect = editButton.element().getBoundingClientRect()
  const menuRect = menu.element().getBoundingClientRect()
  expect(Math.abs(editRect.top - menuRect.top)).toBeLessThan(2)
  await editButton.click()
  expect(edit.mock.calls[0]![0]).toEqual(role)
  await menu.click()
  await page.getByRole('menuitem', { name: '查看权限' }).click()
  await expect.poll(() => open.mock.calls.length).toBe(1)
  expect(open.mock.calls[0]![0]).toEqual(role)
})

test('窄屏长角色名称换行且权限详情和菜单仍可操作', async () => {
  const host = document.createElement('div')
  host.style.width = '320px'
  document.body.append(host)
  const root = createRoot(host)
  const open = vi.fn<(role: Role, trigger: HTMLButtonElement) => void>()
  root.render(
    <ListPanel>
      <RolesList
        roles={[role]}
        organizationId="org-1"
        mayEdit={false}
        editBlocked={false}
        onOpen={open}
        onEdit={() => {}}
      />
    </ListPanel>,
  )
  onTestFinished(() => {
    root.unmount()
    host.remove()
  })
  const details = page.getByRole('button', { name: /查看权限/ })
  await expect.element(details).toBeVisible()
  await details.click()
  expect(open.mock.calls[0]![0]).toEqual(role)
  const menu = page.getByRole('button', { name: /权限管理/ })
  await menu.click()
  await page.getByRole('menuitem', { name: '查看权限' }).click()
  await expect.poll(() => open.mock.calls.length).toBe(2)
})

test('桌面共享角色的操作说明保留足够宽度', async () => {
  const host = document.createElement('div')
  host.style.width = '900px'
  document.body.append(host)
  const root = createRoot(host)
  root.render(
    <ListPanel>
      <RolesList
        roles={[{ ...role, owner_organization_id: undefined }]}
        organizationId="org-1"
        mayEdit={false}
        editBlocked={false}
        onOpen={() => {}}
        onEdit={() => {}}
      />
    </ListPanel>,
  )
  onTestFinished(() => {
    root.unmount()
    host.remove()
  })
  await expect
    .poll(() => host.querySelector('tbody tr td:last-child')?.clientWidth ?? 0)
    .toBeGreaterThan(0)
  expect(
    host.querySelector('tbody tr td:last-child')!.getBoundingClientRect().width,
  ).toBeGreaterThanOrEqual(208)
})
