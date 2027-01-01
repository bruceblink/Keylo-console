import { expect, type Page } from '@playwright/test'

import {
  checkMobileFocus,
  checkMobileHistory,
  checkSidebarKeyboard,
} from './console-navigation-behavior'
import { failure } from './contract-server'
import { test } from './org-contract-cases'
import { orgLogin } from './org-contract-ui'

async function checkShellWidth(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const wrapper = document
          .querySelector('[data-slot="sidebar-wrapper"]')
          ?.getBoundingClientRect()
        const main = document.querySelector('main')?.getBoundingClientRect()
        if (!wrapper || !main) {
          return false
        }
        const inset = window.innerWidth >= 768 ? 9 : 0
        return (
          wrapper.right <= window.innerWidth &&
          window.innerWidth - wrapper.right <= 16 &&
          Math.abs(wrapper.right - main.right - inset) <= 1 &&
          document.documentElement.scrollWidth <= window.innerWidth
        )
      }),
    )
    .toBe(true)
}

async function checkListBorders(page: Page) {
  const table = page.getByRole('main').getByRole('table').first()
  await expect(table.locator('tbody tr').first()).toBeVisible()
  await expect
    .poll(() =>
      table.evaluate((element) => {
        const panel = element.closest('section')?.getBoundingClientRect()
        const main = element.closest('main')
        if (!panel || !main) {
          return false
        }
        const padding = Number.parseFloat(getComputedStyle(main).paddingRight)
        return Math.abs(main.getBoundingClientRect().right - padding - panel.right) <= 1
      }),
    )
    .toBe(true)
  const borders = await table.evaluate((element) => {
    const visible = (style: CSSStyleDeclaration, side: string) => {
      const width = Number.parseFloat(style.getPropertyValue(`border-${side}-width`))
      const color = style.getPropertyValue(`border-${side}-color`)
      return (
        width > 0 &&
        style.getPropertyValue(`border-${side}-style`) !== 'none' &&
        color !== 'transparent' &&
        color !== 'rgba(0, 0, 0, 0)'
      )
    }
    const rows = Array.from(element.querySelectorAll('tr'))
    const cells = rows.map((row) =>
      Array.from(row.querySelectorAll('th, td')).map((cell) => getComputedStyle(cell)),
    )
    const columns = cells.every((row) =>
      row
        .slice(1)
        .every((cell, index) => visible(cell, 'inline-start') || visible(row[index], 'inline-end')),
    )
    const horizontal = cells
      .slice(1)
      .every(
        (row, index) =>
          visible(getComputedStyle(rows[index]), 'bottom') ||
          row.every(
            (cell, column) => visible(cell, 'top') || visible(cells[index][column], 'bottom'),
          ),
      )
    return { columns, horizontal }
  })
  expect(borders).toEqual({ columns: true, horizontal: true })
}

test('shell fills resized windows and keeps list separators visible', async ({ page, orgApi }) => {
  orgApi.modules.push('resources')
  orgApi.permissions.push('organization.parameters.read')
  await page.route('**/api/v1/organizations/org-first/parameters?*', (route) =>
    route.fulfill({
      json: { items: [], pagination: { page: 1, page_size: 20, total: 0, total_pages: 0 } },
    }),
  )
  await page.setViewportSize({ width: 1280, height: 800 })
  await orgLogin(page)
  const sidebar = page.getByRole('navigation', { name: '管理导航' })
  async function navigateTo(name: string) {
    await sidebar.getByRole('link', { name, exact: true }).click()
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
    await checkShellWidth(page)
  }
  async function resize(width: number, height: number) {
    await page.setViewportSize({ width, height })
    await checkShellWidth(page)
    await checkListBorders(page)
  }
  await navigateTo('个人账户')
  await navigateTo('组织成员')
  await navigateTo('角色与权限')
  await navigateTo('参数管理')
  await navigateTo('组织成员')
  await resize(1647, 900)
  await resize(1920, 900)
  await page.getByRole('button', { name: '收起导航', exact: true }).click()
  await checkShellWidth(page)
  await page.getByRole('button', { name: '展开导航', exact: true }).click()
  const rail = page.getByRole('button', { name: '拖动调整侧边栏宽度，点击收起' })
  await rail.press('ArrowRight')
  await checkShellWidth(page)
  await rail.press('ArrowLeft')
  await resize(320, 800)
  await resize(390, 800)
  await resize(1280, 800)
  await resize(1647, 800)
  expect(orgApi.writes).toHaveLength(0)
})

test('organization dashboard displays recorded zero counts and changes range', async ({
  page,
  orgApi,
}) => {
  orgApi.modules.push('resources')
  await orgLogin(page)
  await expect(page.getByRole('heading', { name: '组织审计看板' })).toBeVisible()
  await expect(
    page.getByText('管理操作', { exact: true }).locator('..').getByText('0', { exact: true }),
  ).toBeVisible()
  await expect(page.getByText(/历史覆盖范围未知/)).toBeVisible()
  await expect(page.getByText('本期记录 0 次管理操作。', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '7 天', exact: true }).click()
  await expect(page.getByRole('button', { name: '7 天', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.getByText('查看数据表', { exact: true }).click()
  await expect(page.getByRole('table').locator('tbody tr')).toHaveCount(7)
  await expect(page.getByRole('table').locator('tbody td')).toHaveText(Array(28).fill('0'))
  await expect(page.getByText('本期记录 0 次管理操作。', { exact: true })).toBeVisible()
  expect(orgApi.reads).toContain('/organizations/org-first/dashboard/metrics?range=7d')
})

test('account identity appears only in the sidebar with the current organization', async ({
  page,
  orgApi,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await orgLogin(page)
  const navigation = page.getByRole('navigation', { name: '管理导航' })
  const account = navigation.getByRole('link', { name: '个人账户' })
  await expect(account).toContainText('First organization')
  await expect(page.locator('header').getByText('First organization', { exact: true })).toHaveCount(
    0,
  )
  await expect(page.locator('header').getByText('Test administrator', { exact: true })).toHaveCount(
    0,
  )
  await account.click()
  await page.getByLabel('当前组织', { exact: true }).selectOption('org-second')
  await page.getByRole('button', { name: '切换组织' }).click()
  await expect(account).toContainText('Second organization')
  await expect(account).not.toContainText('First organization')
  expect(orgApi.selected).toBe('org-second')
})

test('sidebar hides the previous organization while the session is uncertain', async ({
  page,
  orgApi,
}) => {
  await orgLogin(page)
  const account = page.getByRole('navigation', { name: '管理导航' }).getByRole('link', {
    name: '个人账户',
  })
  await account.click()
  await page.getByLabel('当前组织', { exact: true }).selectOption('org-second')
  orgApi.override('PUT', '/session/organization', () => failure(503, 'unavailable'))
  orgApi.override('GET', '/session', () => failure(503, 'unavailable'))
  await page.getByRole('button', { name: '切换组织' }).click()
  await expect(account).toContainText('无法确认当前组织')
  await expect(account).not.toContainText('First organization')
  await expect(account).not.toContainText('Second organization')
})

test('collapsed sidebar centers the account icon and keeps its link focusable', async ({
  page,
  orgApi,
}) => {
  await orgLogin(page)
  await page.getByRole('button', { name: '收起导航', exact: true }).click()
  const account = page.getByRole('navigation', { name: '管理导航' }).getByRole('link', {
    name: '个人账户',
  })
  await account.focus()
  await expect(account).toBeFocused()
  await expect
    .poll(() =>
      account.evaluate((link) => {
        const footer = link.parentElement!.getBoundingClientRect()
        const icon = link.firstElementChild!.getBoundingClientRect()
        return {
          centered: Math.abs(footer.left + footer.width / 2 - (icon.left + icon.width / 2)) <= 1,
          contained: icon.left >= footer.left && icon.right <= footer.right,
        }
      }),
    )
    .toEqual({ centered: true, contained: true })
  expect(orgApi.unexpected).toEqual([])
})

test('product shell retains desktop navigation state across authorized page navigation', async ({
  page,
  orgApi,
}) => {
  await orgLogin(page)
  const navigation = page.getByRole('navigation', { name: '管理导航' })
  const organization = navigation.getByRole('button', { name: '折叠或展开组织与权限分组' })
  await expect(organization).toHaveAttribute('aria-expanded', 'true')
  await organization.press('Enter')
  await expect(organization).toHaveAttribute('aria-expanded', 'false')
  await expect(navigation.getByRole('link', { name: '组织成员', exact: true })).toHaveCount(0)
  await organization.press('Enter')
  await navigation.getByRole('link', { name: '组织成员', exact: true }).click()
  await expect(page.getByRole('heading', { name: '组织成员' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: '面包屑导航' })).toContainText('组织成员')
  await expect(navigation.getByRole('link', { name: '组织成员', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await page.getByRole('button', { name: '收起导航', exact: true }).press('Enter')
  await expect(page.getByRole('button', { name: '展开导航', exact: true })).toBeVisible()
  await navigation.getByRole('link', { name: '角色与权限', exact: true }).click()
  await expect(page.getByRole('link', { name: '角色与权限', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await expect(page.getByRole('button', { name: '展开导航', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '展开导航', exact: true }).press('Enter')
  await expect(organization).toHaveAttribute('aria-expanded', 'true')
  expect(orgApi.writes).toHaveLength(0)
})

for (const width of [320, 390]) {
  test(`product shell mobile navigation at ${width}px closes on navigation and Escape`, async ({
    page,
    orgApi,
  }) => {
    await orgLogin(page)
    await page.setViewportSize({ width, height: 844 })
    const trigger = page.getByRole('button', { name: '展开导航', exact: true })
    await trigger.click()
    const drawer = page.getByRole('dialog')
    await expect(drawer).toBeVisible()
    await drawer.getByRole('link', { name: '组织成员', exact: true }).click()
    await expect(drawer).toHaveCount(0)
    await expect(page.getByRole('heading', { name: '组织成员' })).toBeVisible()
    await trigger.click()
    await expect(drawer).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(drawer).toHaveCount(0)
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
    expect(orgApi.writes).toHaveLength(0)
  })
}

test('product shell does not render unavailable or unauthorized navigation groups', async ({
  page,
  orgApi,
}) => {
  orgApi.permissions = ['organization.members.read']
  await orgLogin(page)
  const navigation = page.getByRole('navigation', { name: '管理导航' })
  await expect(navigation.getByRole('link', { name: '组织成员', exact: true })).toBeVisible()
  await expect(navigation.getByRole('link', { name: '角色与权限', exact: true })).toHaveCount(0)
  await expect(navigation.getByRole('button', { name: '折叠或展开系统管理分组' })).toHaveCount(0)
  await expect(navigation.getByRole('button', { name: '折叠或展开审批管理分组' })).toHaveCount(0)
  await expect(navigation.getByRole('button', { name: '折叠或展开安全治理分组' })).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(0)
})

test('page tabs support keyboard navigation, closing and permission refresh', async ({
  page,
  orgApi,
}) => {
  await orgLogin(page)
  const sidebar = page.getByRole('navigation', { name: '管理导航' })
  const tabs = page.getByRole('navigation', { name: '已打开的页面' })
  await sidebar.getByRole('link', { name: '角色与权限', exact: true }).press('Enter')
  await expect(page.getByRole('heading', { name: '角色与权限' })).toBeVisible()
  await expect
    .poll(() => orgApi.workspaceTabs.map((tab) => tab.path))
    .toContain('/organization/roles')
  await sidebar.getByRole('link', { name: '组织成员', exact: true }).press('Enter')
  await expect
    .poll(() => orgApi.workspaceTabs.map((tab) => tab.path))
    .toContain('/organization/members')
  const roles = tabs.getByRole('link', { name: '切换到页面 角色与权限' })
  await roles.press('Enter')
  await expect(roles).toHaveAttribute('aria-current', 'page')
  await tabs.getByRole('button', { name: '关闭页面 角色与权限' }).press('Enter')
  await expect(roles).toHaveCount(0)
  await expect
    .poll(() => orgApi.workspaceTabs.map((tab) => tab.path))
    .not.toContain('/organization/roles')
  await sidebar.getByRole('link', { name: '角色与权限', exact: true }).press('Enter')
  await expect(roles).toBeVisible()
  await expect
    .poll(() => orgApi.workspaceTabs.map((tab) => tab.path))
    .toContain('/organization/roles')
  await sidebar.getByRole('link', { name: '组织成员', exact: true }).press('Enter')
  orgApi.permissions = ['organization.members.read']
  await page.getByRole('button', { name: '刷新页面' }).press('Enter')
  await expect(roles).toHaveCount(0)
  await expect(sidebar.getByRole('link', { name: '角色与权限', exact: true })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '组织成员' })).toBeVisible()
  expect(orgApi.writes).toHaveLength(0)
})

test('product shell resizes sidebar with keyboard and persists width', async ({ page, orgApi }) => {
  await orgLogin(page)
  await checkSidebarKeyboard(page)
  expect(orgApi.writes).toHaveLength(0)
})

for (const width of [320, 390]) {
  test(`product shell mobile history closes navigation at ${width}px`, async ({ page, orgApi }) => {
    await orgLogin(page)
    await checkMobileHistory(page, width)
    expect(orgApi.writes).toHaveLength(0)
  })
}

test('product shell restores focus when mobile navigation closes', async ({ page, orgApi }) => {
  await orgLogin(page)
  await checkMobileFocus(page)
  expect(orgApi.writes).toHaveLength(0)
})
