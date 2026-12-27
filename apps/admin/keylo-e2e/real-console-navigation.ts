import { test } from '@playwright/test'

import {
  checkMobileFocus,
  checkMobileHistory,
  checkSidebarKeyboard,
} from './console-navigation-behavior'
import { businessLogin, selectBusinessOrganization } from './real-business-browser'
import { signOut, step, withOrgBrowser } from './real-org-browser'

test('real console navigation history', async ({ baseURL }) => {
  await withOrgBrowser(baseURL, async (_browser, page) => {
    await businessLogin(page, 'admin')
    await selectBusinessOrganization(page, 'Keylo E2E Admin Organization')
    await step('键盘调整侧栏并检查宽度保存', () => checkSidebarKeyboard(page), page)
    await step('检查 320px 导航前进和后退', () => checkMobileHistory(page, 320), page)
    await step('检查 390px 导航前进和后退', () => checkMobileHistory(page, 390), page)
    await step('检查关闭导航后的焦点', () => checkMobileFocus(page), page)
    await page.setViewportSize({ width: 1280, height: 800 })
    await signOut(page)
  })
})
