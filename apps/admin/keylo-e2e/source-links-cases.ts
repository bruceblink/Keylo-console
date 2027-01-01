import { expect, type Page } from '@playwright/test'

import consolePackage from '../../../package.json' with { type: 'json' }
import adminPackage from '../package.json' with { type: 'json' }
import { test } from './org-contract-cases'

const repository = 'https://github.com/bruceblink/Keylo-console'
const tag = `v${adminPackage.version}`
const sourceRevision = process.env.VITE_KEYLO_CONSOLE_PREVIEW_SOURCE_SHA || tag

async function checkSourceLinks(page: Page, english: boolean) {
  const navigation = page.getByRole('navigation', {
    name: english ? 'Source and license' : '源码与许可',
  })
  const source = navigation.getByRole('link', {
    name: `${english ? 'Source code' : '源代码'} · ${tag}`,
  })
  const license = navigation.getByRole('link', {
    name: `${english ? 'License' : '许可证'} · AGPL-3.0`,
  })
  await expect(source).toBeVisible()
  await expect(source).toHaveAttribute('href', `${repository}/tree/${sourceRevision}`)
  await expect(license).toHaveAttribute('href', `${repository}/blob/${sourceRevision}/LICENSE`)
  await Promise.all(
    [source, license].map(async (link) => {
      await expect(link).toHaveAttribute('target', '_blank')
      await expect(link).toHaveAttribute('rel', 'noreferrer')
    }),
  )
  await source.focus()
  await page.keyboard.press('Tab')
  await expect(license).toBeFocused()
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    .toBe(true)
}

test('版本源码与许可在登录和管理台支持窄屏、暗色及双语', async ({ page, orgApi }) => {
  expect(consolePackage.version).toBe('1.1.0-rc.1')
  expect(adminPackage.version).toBe('1.1.0-rc.1')
  await page.setViewportSize({ width: 320, height: 800 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/sign-in')
  await expect(page.getByRole('button', { name: '登录', exact: true })).toBeVisible()
  await checkSourceLinks(page, false)
  await page.getByRole('button', { name: '切换语言' }).click()
  await page.getByRole('menuitem', { name: 'English' }).click()
  await expect(page.getByRole('menu')).toBeHidden()
  await checkSourceLinks(page, true)
  await page.getByLabel('Username', { exact: true }).fill('test-user')
  await page.getByLabel('Password', { exact: true }).fill('TestPassword1!')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  // 等待登录后的页面完成导航及标题焦点处理。
  await expect(page.getByRole('heading', { name: 'Administration overview' })).toBeFocused()
  await checkSourceLinks(page, true)
  await page.getByRole('button', { name: 'Switch language' }).click()
  await page.getByRole('menuitem', { name: '简体中文' }).click()
  await expect(page.getByRole('menu')).toBeHidden()
  await checkSourceLinks(page, false)
  expect(orgApi.writes).toHaveLength(0)
})
