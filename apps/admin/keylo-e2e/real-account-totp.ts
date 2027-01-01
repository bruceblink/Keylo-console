import { test, type Page } from '@playwright/test'

import { confirmRecoveryCodes, enterInstallationCode } from './real-installation-mfa-flow'

function required(name: string) {
  const value = process.env[name]
  if (!value) {
    throw new Error(`缺少 ${name}`)
  }
  return value
}

// 只报告步骤和状态，不输出密码、密钥、验证码或响应正文。
async function submit(page: Page, path: string, status: number, button: string) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (reply) =>
        reply.request().method() === 'POST' && new URL(reply.url()).pathname === `/api/v1${path}`,
    ),
    page.getByRole('button', { name: button, exact: true }).click(),
  ])
  if (response.status() !== status) {
    throw new Error('服务返回非预期状态')
  }
}

async function login(page: Page, status: number) {
  await page.getByLabel('用户名', { exact: true }).fill(required('KEYLO_E2E_TOTP_USERNAME'))
  await page.getByLabel('密码', { exact: true }).fill(required('KEYLO_E2E_TOTP_PASSWORD'))
  await submit(page, '/session', status, '登录')
}

test('real personal authenticator self-service', async ({ browser, baseURL }) => {
  test.skip(
    process.env.KEYLO_E2E_REAL !== '1' || process.env.KEYLO_E2E_ACCOUNT_TOTP !== '1',
    '需要独立的普通账号和双因素测试环境',
  )
  test.setTimeout(300_000)
  const context = await browser.newContext({ baseURL, locale: 'zh-CN' })
  const page = await context.newPage()
  page.setDefaultTimeout(75_000)
  let stage = '密码登录'
  let secret = ''
  try {
    await page.goto('/sign-in')
    await login(page, 200)
    stage = '打开个人验证器管理'
    await page.goto('/setup/account')
    const section = page
      .getByRole('heading', { name: '验证器管理', exact: true })
      .locator('..')
      .locator('..')
    await section.getByRole('button', { name: '管理验证器' }).click()
    await section.getByLabel('当前密码').fill(required('KEYLO_E2E_TOTP_PASSWORD'))
    await submit(page, '/account/totp/enroll', 200, '生成绑定信息')
    await section.getByText('无法扫描？手动输入密钥', { exact: true }).click()
    secret = (await section.locator('code').innerText()).trim()
    if (!/^[A-Z2-7]+$/.test(secret)) {
      throw new Error('验证器密钥格式无效')
    }
    stage = '验证并启用'
    let step = await enterInstallationCode(section, secret, -1)
    await submit(page, '/account/totp/verify', 200, '验证并启用')
    await confirmRecoveryCodes(page)
    stage = '使用新验证码重新登录'
    await page.getByText('已启用双因素认证，请使用密码和新的验证码重新登录。').waitFor()
    await login(page, 202)
    step = await enterInstallationCode(page, secret, step)
    await submit(page, '/session/verification', 200, '验证并登录')
    stage = '使用新验证码停用'
    await page.goto('/setup/account')
    await section.getByRole('button', { name: '管理验证器' }).click()
    await section.getByLabel('当前密码').fill(required('KEYLO_E2E_TOTP_PASSWORD'))
    await enterInstallationCode(section, secret, step)
    await submit(page, '/account/totp/disable', 200, '停用验证器')
    stage = '停用后密码登录'
    await page.getByText('已停用验证器，请使用密码重新登录。').waitFor()
    await login(page, 200)
    await page.getByRole('heading', { name: '个人账户', exact: true }).waitFor()
    await section.getByRole('button', { name: '管理验证器' }).click()
    await section.getByText('验证器已停用。').waitFor()
  } catch {
    const path = new URL(page.url()).pathname
    const safePath = ['/sign-in', '/setup/account', '/dashboard'].includes(path) ? path : '其他页面'
    const enabledNotice = await page
      .getByText('已启用双因素认证，请使用密码和新的验证码重新登录。')
      .isVisible()
      .catch(() => false)
    const disabledNotice = await page
      .getByText('已停用验证器，请使用密码重新登录。')
      .isVisible()
      .catch(() => false)
    throw new Error(
      `个人验证器真实流程失败：${stage}，页面 ${safePath}，启用提示 ${enabledNotice}，停用提示 ${disabledNotice}`,
    )
  } finally {
    secret = ''
    await context.close()
  }
})
