import { expect, type Page } from '@playwright/test'

export async function checkSidebarKeyboard(page: Page) {
  await page.setViewportSize({ width: 1280, height: 800 })
  const rail = page.getByRole('button', { name: '拖动调整侧边栏宽度，点击收起' })
  const sidebar = page.locator('[data-slot="sidebar-container"]')
  const width = async () => (await sidebar.boundingBox())?.width ?? 0
  await expect(rail).toBeVisible()
  const initial = await width()
  await rail.press('ArrowRight')
  await expect.poll(width).toBe(initial + 16)
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('sidebar_width')))
    .toBe(String(initial + 16))
  await page.reload()
  await expect(rail).toBeVisible()
  await expect.poll(width).toBe(initial + 16)
  await rail.press('ArrowLeft')
  await expect.poll(width).toBe(initial)
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('sidebar_width')))
    .toBe(String(initial))
}

export async function checkMobileHistory(page: Page, width: number) {
  await page.setViewportSize({ width, height: 844 })
  const trigger = page.getByRole('button', { name: '展开导航', exact: true })
  const drawer = page.getByRole('dialog')
  await trigger.click()
  await drawer.getByRole('link', { name: '组织成员', exact: true }).click()
  await expect(page).toHaveURL(/\/organization\/members$/)
  await trigger.click()
  await drawer.getByRole('link', { name: '角色与权限', exact: true }).click()
  await expect(page).toHaveURL(/\/organization\/roles$/)
  await trigger.click()
  await expect(drawer).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(/\/organization\/members$/)
  await expect(drawer).toHaveCount(0)
  await trigger.click()
  await expect(drawer.getByRole('link', { name: '组织成员', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await page.goForward()
  await expect(page).toHaveURL(/\/organization\/roles$/)
  await expect(drawer).toHaveCount(0)
  await trigger.click()
  await expect(drawer.getByRole('link', { name: '角色与权限', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await drawer.getByRole('button', { name: '收起导航', exact: true }).click()
}

export async function checkMobileFocus(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 })
  const trigger = page.getByRole('button', { name: '展开导航', exact: true })
  const drawer = page.getByRole('dialog')
  await trigger.click()
  await expect(drawer).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(drawer).toHaveCount(0)
  await expect(trigger).toBeFocused()
  await trigger.click()
  await drawer.getByRole('button', { name: '收起导航', exact: true }).click()
  await expect(drawer).toHaveCount(0)
  await expect(trigger).toBeFocused()
}
