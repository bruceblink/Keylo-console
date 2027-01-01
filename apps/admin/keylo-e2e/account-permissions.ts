import { type Locator, type Page } from '@playwright/test'

async function openPermissionGroups(groups: Locator, index: number, count: number): Promise<void> {
  if (index === count) {
    return
  }
  const group = groups.nth(index)
  if (!(await group.evaluate((element) => (element as HTMLDetailsElement).open))) {
    await group.locator(':scope > summary').click()
  }
  await openPermissionGroups(groups, index + 1, count)
}

// 展开包含指定权限的原生分组，便于核对实际可见的权限说明。
export async function showAccountPermission(page: Page, permission: string) {
  const label = page.getByText(permission, { exact: true })
  await label.waitFor({ state: 'attached' })
  const groups = page.locator('details').filter({ has: label })
  await openPermissionGroups(groups, 0, await groups.count())
  await label.waitFor({ state: 'visible' })
}
