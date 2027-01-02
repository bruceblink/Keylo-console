import { expect } from '@playwright/test'

import { test } from './org-contract-cases'
import { orgLogin } from './org-contract-ui'

for (const width of [320, 1280]) {
  test(`登录品牌与表单在 ${width}px 下可完成登录`, async ({ page, orgApi }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/sign-in')
    const brand = page.locator('.auth-brand')
    await expect(brand).toHaveCSS('background-image', /keylo-access\.webp\?v=2/)
    await expect(brand.locator('img')).toHaveAttribute('src', '/images/keylo-mark.png?v=2')
    await expect(brand.getByText('Keylo Console', { exact: true })).toBeVisible()
    await expect(brand.getByText('组织、权限与业务管理', { exact: true })).toBeVisible()
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBe(true)
    await orgLogin(page)
    expect(orgApi.writes).toHaveLength(0)
  })
}

test('公共入口按页面设置浏览器标题', async ({ page }) => {
  await page.goto('/account/password-reset')
  await expect(page).toHaveTitle('恢复账户')
  await page.goto('/account/email-verification')
  await expect(page).toHaveTitle('验证邮箱')
  await page.goto('/oidc/authorize')
  await expect(page).toHaveTitle('授权应用')
})

test('本地密码恢复入口可返回登录并关联密码提示', async ({ page, orgApi }) => {
  await page.goto('/sign-in')
  const recovery = page.getByRole('link', { name: '忘记密码？' })
  await expect(recovery).toHaveAttribute('href', '/account/password-reset')
  await recovery.click()
  await expect(page).toHaveURL(/\/account\/password-reset$/)
  await expect(page.getByLabel('邮箱或用户名')).toBeVisible()
  await page.getByRole('link', { name: '返回登录' }).click()
  await expect(page.getByRole('button', { name: '登录', exact: true })).toBeEnabled()
  await page.goto('/account/password-reset#token=synthetic-test-token')
  await expect(page.getByRole('link', { name: '使用恢复码更换验证器' })).toHaveCount(0)
  await expect(page.getByLabel('新密码', { exact: true })).toHaveAccessibleDescription(
    '使用 8–72 个 UTF-8 字节，并包含大写字母、小写字母、数字和特殊字符。',
  )
  await expect(page.getByLabel('确认新密码', { exact: true })).toHaveAttribute(
    'autocomplete',
    'new-password',
  )
  expect(orgApi.writes).toHaveLength(0)
})

test('独立 PKI 模式不显示密码恢复入口', async ({ page, orgApi }) => {
  orgApi.override('GET', '/bootstrap', () => ({
    status: 200,
    json: { ...orgApi.bootstrap(), mode: 'standalone-pki' },
  }))
  await page.goto('/sign-in')
  await expect(page.getByRole('button', { name: '登录', exact: true })).toBeEnabled()
  await expect(page.getByRole('link', { name: '忘记密码？' })).toHaveCount(0)
  await page.getByRole('link', { name: '恢复账户' }).click()
  await expect(page.getByLabel('单枚恢复码')).toBeVisible()
  await page.getByRole('button', { name: '取消', exact: true }).click()
  await expect(page.getByRole('button', { name: '登录', exact: true })).toBeEnabled()
})

test('失效公共链接可以返回登录', async ({ page }) => {
  await page.goto('/account/email-verification#token=one&token=two')
  await expect(page.getByRole('alert')).toBeVisible()
  await page.getByRole('link', { name: '返回登录' }).click()
  await expect(page).toHaveURL(/\/sign-in$/)
})
