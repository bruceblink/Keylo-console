import { type Page } from '@playwright/test'

// 展开包含指定权限的原生分组，便于核对实际可见的权限说明。
export async function showAccountPermission(page: Page, permission: string) {
  const label = page.getByText(permission, { exact: true })
  await label.waitFor({ state: 'attached' })
  const group = page.locator('details').filter({ has: label })
  if (!(await group.evaluate((element) => (element as HTMLDetailsElement).open))) {
    await group.locator('summary').click()
  }
  await label.waitFor({ state: 'visible' })
}
