import '@/styles/index.css'

import { setLocale } from '@/paraglide/runtime.js'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { organizationPermissionSchema, type Role } from './contracts'
import { DirectoryListFilter, memberStatusOptions } from './directory-list-filter'
import { ListPanel } from './list-panel'
import { RolesList } from './roles-list'

const role: Role = {
  id: 'shared-role',
  name: 'organization_admin',
  status: 'active',
  grantable: true,
  removable: true,
  permissions: ['organization.members.read', 'organization.audit.read'],
}

function center(element: Element) {
  const rect = element.getBoundingClientRect()
  return rect.left + rect.width / 2
}

function mount(width: number, content: React.ReactNode) {
  const host = document.createElement('div')
  host.style.width = `${width}px`
  document.body.append(host)
  const root = createRoot(host)
  root.render(<ListPanel>{content}</ListPanel>)
  onTestFinished(() => {
    root.unmount()
    host.remove()
  })
  return host
}

for (const width of [320, 360, 390, 430, 900]) {
  test(`角色表在 ${width}px 下保留所有列并按列居中`, async () => {
    const host = mount(
      width,
      <RolesList
        roles={[role, { ...role, id: 'empty-role', name: '空权限', permissions: [] }]}
        organizationId="org-1"
        mayEdit={false}
        editBlocked={false}
        onOpen={() => {}}
        onEdit={() => {}}
      />,
    )
    await expect.poll(() => host.querySelectorAll('tbody tr').length).toBe(2)
    const headers = [...host.querySelectorAll('th')]
    const cells = [...host.querySelector('tbody tr')!.querySelectorAll('td')]
    expect(headers).toHaveLength(4)
    expect(cells).toHaveLength(4)
    for (const [index, cell] of cells.entries()) {
      expect(getComputedStyle(cell).textAlign).toBe('center')
      expect(Math.abs(center(cell) - center(headers[index]!))).toBeLessThanOrEqual(2)
    }
    const name = cells[0]!.querySelector('button')!
    const status = cells[1]!.querySelector('[data-slot="list-status"]')!
    const action = cells[3]!.querySelector('button')!
    expect(Math.abs(center(name) - center(cells[0]!))).toBeLessThanOrEqual(2)
    expect(Math.abs(center(status) - center(cells[1]!))).toBeLessThanOrEqual(2)
    expect(Math.abs(center(action) - center(cells[3]!))).toBeLessThanOrEqual(2)
    expect(host.scrollWidth).toBeLessThanOrEqual(host.clientWidth)
    expect(host.querySelector('[aria-describedby]')).toBeNull()
    const permissionButton = cells[2]!.querySelector<HTMLButtonElement>('button')
    expect(permissionButton).not.toBeNull()
  })
}

test('窄屏权限数打开角色详情，操作菜单保留触控面积', async () => {
  const onOpen = vi.fn<(role: Role, trigger: HTMLButtonElement) => void>()
  const host = mount(
    320,
    <RolesList
      roles={[role]}
      organizationId="org-1"
      mayEdit={false}
      editBlocked={false}
      onOpen={onOpen}
      onEdit={() => {}}
    />,
  )
  await expect.poll(() => host.querySelectorAll('tbody tr').length).toBe(1)
  const cells = host.querySelectorAll('tbody td')
  const permissionButton = cells[2]!.querySelector<HTMLButtonElement>('button')!
  const action = cells[3]!.querySelector('button')!
  expect(getComputedStyle(permissionButton).display).toBe('inline-flex')
  permissionButton.click()
  expect(onOpen).toHaveBeenCalledWith(role, permissionButton)
  expect(action.getBoundingClientRect().height).toBeGreaterThanOrEqual(40)
})

test('桌面角色权限支持行内展开', async () => {
  const host = mount(
    900,
    <RolesList
      roles={[role]}
      organizationId="org-1"
      mayEdit={false}
      editBlocked={false}
      onOpen={() => {}}
      onEdit={() => {}}
    />,
  )
  await expect.poll(() => host.querySelectorAll('tbody tr').length).toBe(1)
  const details = host.querySelector('details')!
  expect(getComputedStyle(details).display).not.toBe('none')
  details.querySelector('summary')!.click()
  expect(details.open).toBe(true)
})

for (const locale of ['zh-CN', 'en'] as const) {
  test(`320px 的 ${locale} 角色状态和 33 项权限保持可读`, async () => {
    await setLocale(locale, { reload: false })
    onTestFinished(async () => {
      await setLocale('zh-CN', { reload: false })
    })
    const customRole: Role = {
      ...role,
      owner_organization_id: 'org-1',
      name: 'Organization administrator',
      status: 'disabled',
      permissions: organizationPermissionSchema.options.slice(0, 33),
    }
    const host = mount(
      320,
      <RolesList
        roles={[customRole]}
        organizationId="org-1"
        mayEdit={false}
        editBlocked={false}
        onOpen={() => {}}
        onEdit={() => {}}
      />,
    )
    await expect.poll(() => host.querySelectorAll('tbody td').length).toBe(4)
    const cells = host.querySelectorAll<HTMLElement>('tbody td')
    const status = cells[1]!.querySelector<HTMLElement>('[data-slot="list-status"]')!
    expect(status.scrollWidth).toBeLessThanOrEqual(status.clientWidth + 1)
    expect(cells[2]!.querySelector('button')?.textContent).toContain('33')
    expect(host.scrollWidth).toBeLessThanOrEqual(host.clientWidth)
  })
}

for (const width of [320, 360, 390, 430]) {
  test(`目录筛选在 ${width}px 下保持搜索与查询同一行`, async () => {
    const host = mount(
      width,
      <DirectoryListFilter
        label="搜索"
        value={{}}
        options={memberStatusOptions()}
        onApply={() => {}}
      />,
    )
    await expect
      .poll(() => host.querySelector('select')?.getBoundingClientRect().height ?? 0)
      .toBeGreaterThan(0)
    const search = host.querySelector('input')!.getBoundingClientRect()
    const status = host.querySelector('select')!.getBoundingClientRect()
    const buttons = Array.from(host.querySelectorAll('button'), (button) =>
      button.getBoundingClientRect(),
    )
    expect(search.bottom).toBeLessThanOrEqual(status.top)
    for (const button of buttons) {
      expect(
        Math.abs(button.top + button.height / 2 - search.top - search.height / 2),
      ).toBeLessThanOrEqual(2)
    }
    expect(host.scrollWidth).toBeLessThanOrEqual(host.clientWidth)
  })
}

for (const locale of ['zh-CN', 'en'] as const) {
  for (const width of [320, 360, 390, 430]) {
    test(`${locale} ${width}px 无附加筛选时搜索、查询和清除同排`, async () => {
      await setLocale(locale, { reload: false })
      onTestFinished(async () => {
        await setLocale('zh-CN', { reload: false })
      })
      const apply = vi.fn<(value: { q?: string }) => void>()
      const host = mount(
        width - 8,
        <DirectoryListFilter
          label={locale === 'en' ? 'Search parameter keys' : '搜索参数键'}
          value={{}}
          onApply={apply}
        />,
      )
      await expect.poll(() => host.querySelectorAll('button').length).toBe(2)
      const search = host.querySelector('input')!.getBoundingClientRect()
      const buttons = [...host.querySelectorAll('button')].map((button) =>
        button.getBoundingClientRect(),
      )
      for (const button of buttons) {
        expect(
          Math.abs(button.top + button.height / 2 - search.top - search.height / 2),
        ).toBeLessThanOrEqual(2)
        expect(button.height).toBeGreaterThanOrEqual(40)
      }
      expect(search.width).toBeGreaterThanOrEqual(100)
      expect(host.scrollWidth).toBeLessThanOrEqual(host.clientWidth)
    })
  }
}

test('目录搜索支持回车、校验、状态和清除', async () => {
  await setLocale('en', { reload: false })
  onTestFinished(async () => {
    await setLocale('zh-CN', { reload: false })
  })
  const apply = vi.fn<(value: { q?: string; status?: 'active' | 'disabled' }) => void>()
  mount(
    320,
    <DirectoryListFilter
      label="Search"
      value={{}}
      options={memberStatusOptions()}
      onApply={apply}
    />,
  )
  const search = page.getByRole('searchbox', { name: 'Search' })
  await expect.element(search).toBeVisible()
  await search.fill('member')
  await page.getByRole('combobox', { name: 'Status' }).selectOptions('active')
  await search.click()
  await userEvent.keyboard('{Enter}')
  expect(apply).toHaveBeenLastCalledWith({ q: 'member', status: 'active' })
  await search.fill('x'.repeat(101))
  await userEvent.keyboard('{Enter}')
  await expect.element(page.getByRole('alert')).toBeVisible()
  expect(apply).toHaveBeenCalledTimes(1)
  await page.getByRole('button', { name: 'Clear filters' }).click()
  expect(apply).toHaveBeenLastCalledWith({})
  await expect.element(search).toHaveValue('')
  await expect.element(page.getByRole('alert')).not.toBeInTheDocument()
})
