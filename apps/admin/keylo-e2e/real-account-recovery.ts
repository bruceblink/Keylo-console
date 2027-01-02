import { test, type Page } from '@playwright/test'

import {
  confirmRecoveryCodes,
  enterInstallationCode,
  installAndSignIn,
} from './real-installation-mfa-flow'
import { signOut } from './real-org-browser'

function required(name: string) {
  const value = process.env[name]
  if (!value) {
    throw new Error(`缺少 ${name}`)
  }
  return value
}

// 只检查状态。请求、响应正文和页面文字均不得进入失败报告。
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

async function passwordLogin(page: Page, username: string, password: string) {
  await page.getByLabel('用户名', { exact: true }).fill(username)
  await page.getByLabel('密码', { exact: true }).fill(password)
  await submit(page, '/session', 202, '登录')
}

test('real account recovery installation rebind and replacement codes', async ({ page }) => {
  test.skip(
    process.env.KEYLO_E2E_REAL !== '1' || process.env.KEYLO_E2E_ACCOUNT_RECOVERY !== '1',
    '需要独立的全新安装环境',
  )
  test.setTimeout(420_000)
  let stage = '安装并确认离线保存'
  let oldSecret = ''
  let newSecret = ''
  let codes: string[] = []
  try {
    const username = required('KEYLO_E2E_USERNAME')
    const password = required('KEYLO_E2E_PASSWORD')
    const installed = await installAndSignIn(page, {
      credential: required('KEYLO_E2E_INSTALLATION_CREDENTIAL'),
      username,
      password,
      organization: process.env.KEYLO_E2E_ORGANIZATION,
    })
    oldSecret = installed.secret
    codes = installed.recoveryCodes
    stage = '退出并使用恢复码申请换绑'
    await signOut(page)
    const recoveryEntry = page.getByRole('link', { name: /^(忘记密码？|恢复账户)$/ })
    await recoveryEntry.click()
    if (new URL(page.url()).pathname === '/account/password-reset') {
      await page.getByRole('link', { name: '使用恢复码更换验证器' }).click()
    }
    await page.getByLabel('用户名', { exact: true }).fill(username)
    await page.getByLabel('当前密码').fill(password)
    await page.getByLabel('单枚恢复码').fill(codes[0]!)
    await submit(page, '/account/totp/rebind', 200, '生成新绑定信息')
    await page.getByText('无法扫描？手动输入密钥', { exact: true }).click()
    newSecret = (await page.locator('form code').innerText()).trim()
    if (!/^[A-Z2-7]{32}$/.test(newSecret) || newSecret === oldSecret) {
      throw new Error('新密钥无效')
    }
    stage = '确认新验证器及恢复码'
    let step = await enterInstallationCode(page, newSecret, -1)
    await submit(page, '/account/totp/rebind/confirm', 200, '验证并更换')
    const newCodes = await confirmRecoveryCodes(page)
    if (newCodes.some((code) => codes.includes(code))) {
      throw new Error('恢复码未替换')
    }
    stage = '拒绝旧恢复码'
    await recoveryEntry.click()
    if (new URL(page.url()).pathname === '/account/password-reset') {
      await page.getByRole('link', { name: '使用恢复码更换验证器' }).click()
    }
    await page.getByLabel('用户名', { exact: true }).fill(username)
    await page.getByLabel('当前密码').fill(password)
    await page.getByLabel('单枚恢复码').fill(codes[1]!)
    await submit(page, '/account/totp/rebind', 403, '生成新绑定信息')
    await page.getByRole('button', { name: '取消', exact: true }).click()
    stage = '拒绝旧验证器'
    await passwordLogin(page, username, password)
    await enterInstallationCode(page, oldSecret, -1)
    await submit(page, '/session/verification', 401, '验证并登录')
    await page.getByRole('button', { name: '返回登录', exact: true }).click()
    stage = '使用新验证器登录'
    await passwordLogin(page, username, password)
    step = await enterInstallationCode(page, newSecret, step)
    await submit(page, '/session/verification', 200, '验证并登录')
    stage = '本人补领恢复码'
    await page.goto('/setup/account')
    await page.getByRole('button', { name: '管理验证器' }).click()
    await page.getByRole('button', { name: '重新生成恢复码' }).click()
    await page.getByLabel('当前密码').fill(password)
    await enterInstallationCode(page, newSecret, step)
    await submit(page, '/account/totp/recovery-codes', 200, '重新生成恢复码')
    const replaced = await confirmRecoveryCodes(page)
    if (replaced.some((code) => newCodes.includes(code))) {
      throw new Error('恢复码未替换')
    }
  } catch {
    throw new Error(`真实账号恢复流程失败，阶段：${stage}`)
  } finally {
    oldSecret = ''
    newSecret = ''
    codes = []
  }
})
