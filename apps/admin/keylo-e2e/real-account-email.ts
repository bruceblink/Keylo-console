import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'

import { test, type Page } from '@playwright/test'

import { enterInstallationCode, installAndSignIn } from './real-installation-mfa-flow'
import { signOut } from './real-org-browser'

function required(name: string) {
  const value = process.env[name]
  if (!value) {
    throw new Error(`缺少 ${name}`)
  }
  return value
}

class StatusFailure extends Error {}

function requireStatus(actual: number, expected: number) {
  if (actual !== expected) {
    throw new StatusFailure(`HTTP ${actual}，预期 ${expected}`)
  }
}

function mailpitOrigin() {
  const url = new URL(required('KEYLO_E2E_SMTP_API_URL'))
  if (
    url.protocol !== 'http:' ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error('邮件测试仅允许无凭据的本机 Mailpit 地址')
  }
  return url.origin
}

type MailList = { messages: { ID: string; Subject: string; To: { Address: string }[] }[] }

async function readEmailLink(origin: string, recipient: string, base: string, path: string) {
  const list = await fetch(`${origin}/api/v1/messages?limit=100`, {
    signal: AbortSignal.timeout(3000),
  })
  if (!list.ok) {
    throw new Error('邮件列表不可用')
  }
  const data = (await list.json()) as MailList
  const subject =
    path === '/account/email-verification'
      ? 'Verify your Keylo email address'
      : 'Reset your Keylo password'
  const message = data.messages.find(
    (item) =>
      item.Subject === subject &&
      item.To.some((to) => to.Address.toLowerCase() === recipient) &&
      /^[A-Za-z0-9_-]+$/.test(item.ID),
  )
  if (!message) {
    return undefined
  }
  const reply = await fetch(`${origin}/api/v1/message/${message.ID}`, {
    signal: AbortSignal.timeout(3000),
  })
  if (!reply.ok) {
    return undefined
  }
  const body = (await reply.json()) as { Text?: string }
  return (body.Text ?? '')
    .match(/https?:\/\/[^\s]+/g)
    ?.map((value) => new URL(value))
    .find(
      (link) =>
        link.origin === new URL(base).origin &&
        link.pathname === path &&
        !link.search &&
        /^#token=[A-Za-z0-9_-]+$/.test(link.hash),
    )?.href
}

// 仅在内存中轮询本次收件人的链接。失败消息不包含邮件或令牌。
async function emailLink(
  origin: string,
  recipient: string,
  base: string,
  path: string,
  deadline = Date.now() + 30_000,
): Promise<string> {
  const link = await readEmailLink(origin, recipient, base, path)
  if (link) {
    return link
  }
  if (Date.now() >= deadline) {
    throw new Error('未收到匹配的本机测试邮件')
  }
  await delay(500)
  return emailLink(origin, recipient, base, path, deadline)
}

async function submit(page: Page, path: string, status: number, button: string) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (reply) => reply.request().method() === 'POST' && new URL(reply.url()).pathname === path,
    ),
    page.getByRole('button', { name: button, exact: true }).click(),
  ])
  requireStatus(response.status(), status)
}

async function login(page: Page, username: string, password: string, status: number) {
  await page.getByLabel('用户名', { exact: true }).fill(username)
  await page.getByLabel('密码', { exact: true }).fill(password)
  await submit(page, '/api/v1/session', status, '登录')
}

test('real email binding and password reset preserve authenticator and recovery codes', async ({
  browser,
  baseURL,
}) => {
  test.skip(
    process.env.KEYLO_E2E_REAL !== '1' || process.env.KEYLO_E2E_ACCOUNT_EMAIL !== '1',
    '需要独立的全新安装和本机邮件服务',
  )
  test.setTimeout(420_000)
  if (!baseURL) {
    throw new Error('缺少本机测试站点')
  }
  const origin = mailpitOrigin()
  const context = await browser.newContext({ baseURL, locale: 'zh-CN' })
  const publicContext = await browser.newContext({ baseURL, locale: 'zh-CN' })
  const page = await context.newPage()
  const publicPage = await publicContext.newPage()
  page.setDefaultTimeout(75_000)
  publicPage.setDefaultTimeout(75_000)
  let stage = '初始化验证器'
  try {
    const username = required('KEYLO_E2E_USERNAME')
    const password = required('KEYLO_E2E_PASSWORD')
    const newPassword = `Aa1!${randomUUID()}`
    const address = `keylo-${randomUUID()}@example.test`
    const installed = await installAndSignIn(page, {
      credential: required('KEYLO_E2E_INSTALLATION_CREDENTIAL'),
      username,
      password,
      organization: process.env.KEYLO_E2E_ORGANIZATION,
    })
    stage = '绑定邮箱'
    await page.goto('/setup/account')
    await page.getByRole('button', { name: '绑定或重新验证邮箱' }).click()
    await page.getByLabel('邮箱地址', { exact: true }).fill(address)
    await page.getByLabel('当前密码', { exact: true }).fill(password)
    const step = await enterInstallationCode(page, installed.secret, installed.loginStep)
    await submit(page, '/api/v1/account/email/requests', 202, '发送验证链接')
    await page.getByText('验证链接已发送。请在当前浏览器打开邮件链接并确认。').waitFor()
    const verify = await emailLink(origin, address, baseURL, '/account/email-verification')
    await page.goto(verify)
    await submit(page, '/v1/auth/email-verification/confirm', 200, '验证邮箱')
    await page.getByText('邮箱已验证。', { exact: true }).waitFor()
    stage = '通过邮件重置密码'
    await publicPage.goto('/account/password-reset')
    await publicPage.getByLabel('邮箱或用户名').fill(address)
    await submit(publicPage, '/v1/auth/password-reset/request', 200, '发送恢复邮件')
    const reset = await emailLink(origin, address, baseURL, '/account/password-reset')
    await publicPage.goto(reset)
    await publicPage.getByLabel('新密码', { exact: true }).fill(newPassword)
    await publicPage.getByLabel('确认新密码', { exact: true }).fill(newPassword)
    await submit(publicPage, '/v1/auth/password-reset/confirm', 200, '更新密码')
    stage = '等待密码重置完成提示'
    await publicPage.getByText('密码已更新，请使用新密码登录。').waitFor()
    stage = '核对旧会话已失效'
    const oldSessionStatus = await page.evaluate(
      async () =>
        (await fetch('/api/v1/session', { credentials: 'same-origin', cache: 'no-store' })).status,
    )
    requireStatus(oldSessionStatus, 401)
    stage = '旧密码登录被拒绝'
    await publicPage.goto('/sign-in')
    await login(publicPage, username, password, 401)
    stage = '新密码登录要求双因素验证'
    await login(publicPage, username, newPassword, 202)
    stage = '原验证器验证码登录'
    const nextStep = await enterInstallationCode(publicPage, installed.secret, step)
    await submit(publicPage, '/api/v1/session/verification', 200, '验证并登录')
    stage = '退出后使用离线恢复码申请换绑'
    await signOut(publicPage)
    await publicPage.getByRole('link', { name: '忘记密码？' }).click()
    await publicPage.getByRole('link', { name: '使用恢复码更换验证器' }).click()
    await publicPage.getByLabel('用户名', { exact: true }).fill(username)
    await publicPage.getByLabel('当前密码').fill(newPassword)
    await publicPage.getByLabel('单枚恢复码').fill(installed.recoveryCodes[0]!)
    await submit(publicPage, '/api/v1/account/totp/rebind', 200, '生成新绑定信息')
    stage = '确认新验证器'
    await publicPage.getByText('无法扫描？手动输入密钥', { exact: true }).click()
    const secret = (await publicPage.locator('form code').innerText()).trim()
    await enterInstallationCode(publicPage, secret, nextStep)
    await submit(publicPage, '/api/v1/account/totp/rebind/confirm', 200, '验证并更换')
    await publicPage.getByRole('region', { name: '离线恢复码' }).waitFor()
  } catch (error) {
    const detail = error instanceof StatusFailure ? `（${error.message}）` : ''
    throw new Error(`真实邮箱恢复流程失败，阶段：${stage}${detail}`)
  } finally {
    await context.close()
    await publicContext.close()
  }
})
