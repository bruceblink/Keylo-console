import { expect } from '@playwright/test'

import { failure } from './contract-server'
import { test } from './org-contract-cases'
import { orgLogin } from './org-contract-ui'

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
