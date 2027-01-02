import { expect, test as base } from '@playwright/test'

import adminPackage from '../package.json' with { type: 'json' }
import { ContractServer, failure, syntheticRecoveryCodes } from './contract-server'

const test = base.extend<{ api: ContractServer }>({
  api: async ({ page, baseURL }, use) => {
    const api = new ContractServer()
    await api.attach(page, baseURL)
    await use(api)
    expect(api.unexpected).toEqual([])
  },
})

test('多组织安装使用固定地址并绑定验证器', async ({ page, api }) => {
  api.installation = 'setup_required'
  api.mode = 'saas-platform'
  api.publicUrl = 'https://console.example.test'
  api.mfaRequired = true
  let submitted = false
  api.override('POST', '/installation', (request) => {
    const body = request.postDataJSON() as Record<string, unknown>
    expect(body.mode).toBe('platform')
    expect(body.deployment_mode).toBe('saas-platform')
    expect(body.public_url).toBe(api.publicUrl)
    expect(body).not.toHaveProperty('organization_name')
    expect(body.site_name).toBe('示例运营方')
    const totp = body.totp as { secret: string; code: string }
    expect(/^[A-Z2-7]{32}$/.test(totp.secret)).toBe(true)
    expect(totp.code === '123456').toBe(true)
    submitted = true
    api.installation = 'ready'
    expect(body.recovery_codes).toBe(true)
    return {
      status: 201,
      json: {
        organization_id: null,
        administrator_id: 'user-one',
        recovery_codes: syntheticRecoveryCodes,
      },
    }
  })
  await page.setViewportSize({ width: 375, height: 740 })
  await page.goto('/setup')
  const sourceLinks = page.getByRole('navigation', { name: '源码与许可' })
  const source = sourceLinks.getByRole('link', { name: `源代码 · v${adminPackage.version}` })
  const license = sourceLinks.getByRole('link', { name: '许可证 · AGPL-3.0' })
  await expect(source).toBeVisible()
  await expect(source).toHaveAttribute(
    'href',
    `https://github.com/bruceblink/Keylo-console/tree/v${adminPackage.version}`,
  )
  await expect(license).toBeVisible()
  await expect(license).toHaveAttribute(
    'href',
    `https://github.com/bruceblink/Keylo-console/blob/v${adminPackage.version}/LICENSE`,
  )
  await expect(page.getByLabel('公开地址')).toHaveValue(api.publicUrl)
  await expect(page.getByLabel('公开地址')).toHaveAttribute('readonly', '')
  await expect(page.getByLabel('站点名称')).toHaveAccessibleDescription(/初始化不会创建客户租户/)
  await page.getByLabel('站点名称').fill('示例运营方')
  await page.getByLabel('初始化凭据').fill('synthetic-credential')
  await page.getByRole('button', { name: '下一步' }).click()
  await page.getByLabel('管理员用户名').fill('admin')
  await page.getByLabel('管理员密码').fill('TestPassword1!')
  await page.getByRole('button', { name: '下一步' }).click()
  await expect(page.getByLabel('组织名称')).toHaveCount(0)
  await expect(page.getByText('此部署要求管理员绑定验证器', { exact: true })).toBeVisible()
  await expect(page.getByRole('img', { name: /二维码/ })).toBeVisible()
  await page.getByLabel('验证码').fill('123456')
  await page.getByRole('button', { name: '完成初始化' }).click()
  await expect(page.getByRole('button', { name: '确认保存并继续' })).toBeDisabled()
  await page.getByRole('checkbox', { name: '我已将全部恢复码离线保存' }).click()
  await page.getByRole('button', { name: '确认保存并继续' }).click()
  await expect(page.getByRole('status')).toContainText('等待验证码更新')
  expect(submitted).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

for (const width of [320, 768]) {
  test(`安装向导在 ${width}px 下对齐操作并支持手动绑定`, async ({ page, api }) => {
    api.installation = 'setup_required'
    api.mode = 'standalone-admin'
    api.mfaRequired = true
    await page.setViewportSize({ width, height: 850 })
    await page.goto('/setup')
    await page.getByLabel('初始化凭据').fill('synthetic-credential')
    await page.getByRole('button', { name: '下一步' }).click()
    await page.getByLabel('管理员用户名').fill('admin')
    await page.getByLabel('管理员密码').fill('TestPassword1!')
    await page.getByRole('button', { name: '下一步' }).click()

    const back = await page.getByRole('button', { name: '上一步' }).boundingBox()
    const finish = await page.getByRole('button', { name: '完成初始化' }).boundingBox()
    expect(back).not.toBeNull()
    expect(finish).not.toBeNull()
    expect(back!.height).toBeGreaterThanOrEqual(44)
    expect(finish!.height).toBe(back!.height)
    expect(finish!.y).toBe(back!.y)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

    const manual = page.getByText('无法扫描？手动输入密钥', { exact: true })
    await expect(manual).toBeVisible()
    await manual.focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('section code')).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(page.locator('section code')).toBeHidden()
    await expect(page.getByLabel('验证码')).toBeVisible()
  })
}

test('安装验证器错误回填后可以修正', async ({ page, api }) => {
  api.installation = 'setup_required'
  let attempts = 0
  api.override('POST', '/installation', () => {
    if (++attempts === 1) {
      return failure(400, 'validation_failed', {
        issues: [{ path: ['totp.code'], code: 'invalid', message: '内部错误' }],
      })
    }
    api.installation = 'ready'
    return {
      status: 201,
      json: {
        organization_id: null,
        administrator_id: 'user-one',
        recovery_codes: syntheticRecoveryCodes,
      },
    }
  })
  await page.goto('/setup')
  await page.getByLabel('初始化凭据').fill('synthetic-credential')
  await page.getByRole('button', { name: '下一步' }).click()
  await page.getByLabel('管理员用户名').fill('admin')
  await page.getByLabel('管理员密码').fill('TestPassword1!')
  await page.getByRole('button', { name: '下一步' }).click()
  await page.getByLabel('启用验证器').check()
  await page.getByLabel('验证码').fill('123456')
  await page.getByRole('button', { name: '完成初始化' }).click()
  await expect(page.getByLabel('验证码')).toHaveAttribute('aria-invalid', 'true')
  await page.getByLabel('验证码').fill('654321')
  await page.getByRole('button', { name: '完成初始化' }).click()
  await page.getByRole('checkbox', { name: '我已将全部恢复码离线保存' }).click()
  await page.getByRole('button', { name: '确认保存并继续' }).click()
  await expect(page.getByRole('status')).toContainText('等待验证码更新')
  expect(attempts).toBe(2)
})

for (const path of ['/setup', '/sign-in']) {
  test(`必需验证器不可用时提示配置并重试 ${path}`, async ({ page, api }) => {
    api.installation = 'unavailable'
    api.mfaRequired = true
    api.mfaAvailable = false
    await page.goto(path)
    await expect(page.getByRole('alert')).toContainText('服务未配置多因素认证密钥')
    await expect(page.getByRole('button', { name: '下一步' })).toHaveCount(0)
    api.installation = 'setup_required'
    api.mfaAvailable = true
    await page.getByRole('button', { name: '重试' }).click()
    await expect(page.getByRole('button', { name: '下一步' })).toBeVisible()
  })
}
