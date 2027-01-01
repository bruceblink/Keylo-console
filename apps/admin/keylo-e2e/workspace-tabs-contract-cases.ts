import { expect, test as base, type Locator } from '@playwright/test'

import { failure } from './contract-server'
import { JobsContractServer } from './jobs-contract-server'
import { test } from './org-contract-cases'
import { orgLogin } from './org-contract-ui'

const layoutTest = base.extend<{ jobsApi: JobsContractServer }>({
  jobsApi: async ({ page, baseURL }, use) => {
    const api = new JobsContractServer()
    await api.attach(page, baseURL)
    await use(api)
    expect(api.unexpected).toEqual([])
  },
})

async function expectInsideScroller(item: Locator) {
  await expect
    .poll(() =>
      item.evaluate((element) => {
        const scroller = element.closest('ul, nav')!
        const bounds = scroller.getBoundingClientRect()
        const rect = element.getBoundingClientRect()
        return rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1
      }),
    )
    .toBe(true)
}

for (const width of [320, 390]) {
  layoutTest(`long English navigation and filters fit at ${width}px`, async ({ page, jobsApi }) => {
    jobsApi.workspaceTabs = [
      { path: '/setup/account', pinned: false },
      { path: '/dictionaries', pinned: false },
      { path: '/dictionaries/jobs', pinned: false },
    ]
    await page.setViewportSize({ width, height: 740 })
    await orgLogin(page)
    await page.getByRole('button', { name: '切换语言' }).click()
    await page.getByRole('menuitem', { name: 'English' }).click()
    await page.goto('/dictionaries/jobs')
    await expect(
      page.getByRole('heading', { name: 'Dictionary import and export jobs' }),
    ).toBeVisible()
    if (width === 320) {
      await page.getByRole('button', { name: 'Switch to dark mode' }).click()
      await expect(page.locator('html')).toHaveClass(/dark/)
    }

    const tabs = page.getByRole('navigation', { name: 'Open pages' })
    const current = tabs.getByRole('link', { name: /Dictionary import and export jobs/ })
    await expect(current).toHaveAttribute('aria-current', 'page')
    await expectInsideScroller(current.locator('..'))
    await expect(current).toHaveAttribute(
      'title',
      'Current organization · Dictionary import and export jobs',
    )
    const pin = tabs.getByRole('button', { name: /Pin page.*Dictionary import and export jobs/ })
    const close = tabs.getByRole('button', {
      name: /Close page.*Dictionary import and export jobs/,
    })
    await expectInsideScroller(pin)
    await expectInsideScroller(close)
    await tabs.getByRole('link', { name: /Administration overview/ }).focus()
    await expectInsideScroller(tabs.getByRole('link', { name: /Administration overview/ }))
    await close.focus()
    await expect(close).toBeFocused()
    await expectInsideScroller(close)

    const workspace = page.getByRole('navigation', { name: 'Workspace pages' })
    const selected = workspace.getByRole('link', { name: /Dictionary import and export jobs/ })
    await expect(selected).toHaveAttribute('aria-current', 'page')
    await expectInsideScroller(selected)
    const first = workspace.getByRole('link').first()
    await first.focus()
    await expectInsideScroller(first)
    await selected.focus()
    await expectInsideScroller(selected)
    const search = page.getByRole('searchbox', { name: 'Search jobs' })
    const geometry = await search.evaluate((input) => {
      const rect = input.getBoundingClientRect()
      const parent = input.parentElement!.getBoundingClientRect()
      return { width: rect.width, available: parent.width }
    })
    expect(geometry.width).toBeGreaterThanOrEqual(geometry.available - 1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.setViewportSize({ width: width === 320 ? 390 : 320, height: 740 })
    await expectInsideScroller(current.locator('..'))
    await expectInsideScroller(selected)
  })
}

layoutTest(
  'desktop filters align labeled and unlabeled controls with actions',
  async ({ page, jobsApi }) => {
    jobsApi.permissions.push('organization.members.read', 'organization.members.roles.read')
    await page.setViewportSize({ width: 1440, height: 900 })
    await orgLogin(page)
    await page.getByRole('button', { name: '切换语言' }).click()
    await page.getByRole('menuitem', { name: 'English' }).click()

    async function expectAligned() {
      const controls = [
        page.getByRole('searchbox'),
        page.getByRole('combobox').first(),
        page.getByRole('button', { name: 'Search', exact: true }),
      ]
      const bottoms = await Promise.all(
        controls.map((control) =>
          control.evaluate((element) => element.getBoundingClientRect().bottom),
        ),
      )
      expect(Math.max(...bottoms) - Math.min(...bottoms)).toBeLessThanOrEqual(2)
    }

    await page.goto('/dictionaries/jobs')
    await expect(page.getByRole('combobox', { name: 'Job status' })).toBeVisible()
    await expectAligned()
    await page.goto('/organization/members')
    await expect(page.getByRole('heading', { name: 'Organization members' })).toBeVisible()
    await expectAligned()
  },
)

test('workspace page links have visible borders and a distinct current page', async ({
  page,
  orgApi,
}) => {
  await orgLogin(page)
  await page.goto('/setup/account')
  const tabs = page.getByRole('navigation', { name: '已打开的页面' })
  const home = tabs.getByRole('link', { name: '切换到页面 管理概览' })
  const account = tabs.getByRole('link', { name: '切换到页面 个人账户' })
  await expect(account).toHaveAttribute('aria-current', 'page')
  await expect(home).toBeVisible()
  const borders = await account.evaluate((link) => {
    const current = link.parentElement!
    const previous = current.previousElementSibling!
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const context = canvas.getContext('2d')!
    function color(value: string) {
      context.clearRect(0, 0, 1, 1)
      context.fillStyle = value
      context.fillRect(0, 0, 1, 1)
      return [...context.getImageData(0, 0, 1, 1).data]
    }
    const active = getComputedStyle(current)
    const inactive = getComputedStyle(previous)
    const indicator = getComputedStyle(current, '::after')
    return {
      current: [
        active.borderTopStyle,
        parseFloat(active.borderTopWidth),
        color(active.borderTopColor),
      ],
      previous: [
        inactive.borderTopStyle,
        parseFloat(inactive.borderTopWidth),
        color(inactive.borderTopColor),
      ],
      indicator: [
        indicator.borderBottomStyle,
        parseFloat(indicator.borderBottomWidth),
        color(indicator.borderBottomColor),
      ],
    }
  })
  for (const border of [borders.current, borders.previous, borders.indicator]) {
    expect(border[0]).toBe('solid')
    expect(border[1]).toBeGreaterThan(0)
    expect((border[2] as number[])[3]).toBeGreaterThan(0)
  }
  expect(borders.current[2]).not.toEqual(borders.previous[2])
  expect(orgApi.unexpected).toEqual([])
})

test('workspace tabs pin, restore and close across reloads', async ({ page, orgApi }) => {
  await orgLogin(page)
  await page.goto('/setup/account')
  const tabs = page.getByRole('navigation', { name: '已打开的页面' })
  const pin = tabs.getByRole('button', { name: '固定页面 个人账户' })
  await expect(pin).toBeVisible()
  await expect
    .poll(() => orgApi.workspaceTabs.some((tab) => tab.path === '/setup/account'))
    .toBe(true)
  await pin.click()
  await expect
    .poll(() => orgApi.workspaceTabs)
    .toContainEqual({
      path: '/setup/account',
      pinned: true,
    })
  await page.reload()
  await expect(tabs.getByRole('button', { name: '取消固定页面 个人账户' })).toBeVisible()
  await expect(tabs.getByRole('button', { name: '关闭页面 个人账户' })).toHaveCount(0)
  await tabs.getByRole('button', { name: '取消固定页面 个人账户' }).click()
  await expect
    .poll(() => orgApi.workspaceTabs)
    .toContainEqual({
      path: '/setup/account',
      pinned: false,
    })
  await tabs.getByRole('button', { name: '关闭页面 个人账户' }).click()
  await expect.poll(() => orgApi.workspaceTabs).toEqual([])
  await expect(page.getByRole('heading', { name: '管理概览', exact: true })).toBeVisible()
})

test('delayed workspace saves do not announce an unknown result while writing', async ({
  page,
  orgApi,
}) => {
  await orgLogin(page)
  await page.goto('/setup/account')
  const tabs = page.getByRole('navigation', { name: '已打开的页面' })
  await expect
    .poll(() => orgApi.workspaceTabs.some((tab) => tab.path === '/setup/account'))
    .toBe(true)
  await page.evaluate(() => {
    const root = document.documentElement
    root.dataset.unknownSeen = 'false'
    new MutationObserver(() => {
      if (document.body.innerText.includes('无法确认操作结果')) {
        root.dataset.unknownSeen = 'true'
      }
    }).observe(root, { childList: true, subtree: true, characterData: true })
  })
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/v1/account/workspace-tabs', async (route) => {
    if (route.request().method() === 'PUT') {
      await gate
    }
    await route.fallback()
  })
  const request = page.waitForRequest(
    (r) => r.method() === 'PUT' && r.url().endsWith('/account/workspace-tabs'),
  )
  await tabs.getByRole('button', { name: '固定页面 个人账户' }).click()
  await request
  await expect(tabs.getByRole('button', { name: '取消固定页面 个人账户' })).toBeVisible()
  const saving = page.getByRole('status', { name: '正在保存工作区页面' })
  await expect(saving).toBeVisible()
  const progress = saving.locator('[aria-hidden="true"]')
  await expect(progress).toHaveCSS('animation-name', 'workspace-save')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(progress).toHaveCSS('animation-name', 'none')
  await expect(page.getByRole('alert').filter({ hasText: '无法确认操作结果' })).toHaveCount(0)
  release()
  await expect
    .poll(() => orgApi.workspaceTabs)
    .toContainEqual({ path: '/setup/account', pinned: true })
  await expect(saving).toHaveCount(0)
  await expect(page.locator('html')).toHaveAttribute('data-unknown-seen', 'false')
})

test('workspace tabs conflict requires an explicit reload', async ({ page, orgApi }) => {
  await orgLogin(page)
  await page.goto('/setup/account')
  const tabs = page.getByRole('navigation', { name: '已打开的页面' })
  const pin = tabs.getByRole('button', { name: '固定页面 个人账户' })
  await expect(pin).toBeVisible()
  await expect
    .poll(() => orgApi.workspaceTabs.some((tab) => tab.path === '/setup/account'))
    .toBe(true)
  let writes = 0
  orgApi.override('PUT', '/account/workspace-tabs', () => {
    writes++
    orgApi.workspaceTabs = [
      { path: '/setup/account', pinned: false },
      { path: '/inbox', pinned: true },
    ]
    orgApi.workspaceVersion++
    return failure(412, 'version_conflict')
  })
  await pin.click()
  const reload = page.getByRole('button', { name: '重新加载工作区' })
  await expect(reload).toBeVisible()
  expect(writes).toBe(1)
  await reload.click()
  await expect(reload).toHaveCount(0)
  await expect(tabs.getByRole('button', { name: '固定页面 个人账户' })).toBeVisible()
  expect(writes).toBe(1)
})

test('workspace tabs refresh restores the current server list', async ({ page, orgApi }) => {
  await orgLogin(page)
  const tabs = page.getByRole('navigation', { name: '已打开的页面' })
  await expect(tabs.getByRole('link', { name: '切换到页面 管理概览' })).toBeVisible()
  orgApi.workspaceTabs = [{ path: '/setup/account', pinned: true }]
  orgApi.workspaceVersion++
  await page.getByRole('button', { name: '刷新页面', exact: true }).click()
  await expect(tabs.getByRole('link', { name: '切换到页面 个人账户' })).toBeVisible()
  await expect(tabs.getByRole('button', { name: '取消固定页面 个人账户' })).toBeVisible()
  await expect(tabs.getByRole('button', { name: '关闭页面 个人账户' })).toHaveCount(0)
})
