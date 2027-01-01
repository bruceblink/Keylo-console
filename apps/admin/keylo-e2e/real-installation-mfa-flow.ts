import { createHmac } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'

import { type Locator, type Page } from '@playwright/test'

export type InstallationAccount = {
  credential: string
  username: string
  password: string
  organization?: string
}

// 验证器密钥只保留在当前测试进程内。
function totp(secret: string, step: number) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  const bytes: number[] = []
  let bits = 0
  let buffer = 0
  for (const character of secret) {
    const value = alphabet.indexOf(character)
    if (value < 0) {
      throw new Error('验证器密钥格式无效')
    }
    buffer = (buffer << 5) | value
    bits += 5
    if (bits >= 8) {
      bits -= 8
      bytes.push((buffer >>> bits) & 255)
    }
  }
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const digest = createHmac('sha1', Buffer.from(bytes)).update(counter).digest()
  const offset = digest[digest.length - 1] & 15
  return ((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).toString().padStart(6, '0')
}

async function submit(page: Page, path: string, status: number, button: string) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (reply) =>
        reply.request().method() === 'POST' && new URL(reply.url()).pathname === `/api/v1${path}`,
    ),
    page.getByRole('button', { name: button, exact: true }).click(),
  ])
  if (response.status() !== status) {
    throw new Error('服务返回了非预期状态')
  }
}

// 码组只在进程内使用。失败消息不得包含页面文字或恢复码。
export async function confirmRecoveryCodes(page: Page) {
  const section = page.getByRole('region', { name: '离线恢复码' })
  await section.waitFor()
  const codes = await section.locator('ol li').allTextContents()
  if (
    codes.length !== 10 ||
    new Set(codes).size !== 10 ||
    codes.some((code) => !/^[0-9a-f]{8}(-[0-9a-f]{8}){3}$/.test(code))
  ) {
    throw new Error('恢复码响应格式无效')
  }
  await section.getByRole('checkbox', { name: '我已将全部恢复码离线保存' }).click()
  await section.getByRole('button', { name: '确认保存并继续' }).click()
  return codes
}

// 服务拒绝重复使用验证码。等待下一个周期后再提交。
export async function enterInstallationCode(
  scope: Page | Locator,
  secret: string,
  previousStep: number,
) {
  const next = (previousStep + 1) * 30_000 + 1000
  if (Date.now() < next) {
    await delay(next - Date.now())
  }
  const step = Math.floor(Date.now() / 30_000)
  await scope.getByLabel('验证码', { exact: true }).fill(totp(secret, step))
  return step
}

export async function installAndSignIn(
  page: Page,
  account: InstallationAccount,
  requireSaas = false,
  onSignIn?: () => void,
) {
  await page.goto('/setup')
  if (requireSaas) {
    await page.getByText(/部署模式[:：]\s*多组织平台/).waitFor()
  }
  await page.getByLabel('初始化凭据', { exact: true }).fill(account.credential)
  await page.getByRole('button', { name: '下一步', exact: true }).click()
  await page.getByLabel('管理员用户名', { exact: true }).fill(account.username)
  await page.getByLabel('管理员密码', { exact: true }).fill(account.password)
  await page.getByRole('button', { name: '下一步', exact: true }).click()
  if (await page.getByLabel('组织名称', { exact: true }).isVisible()) {
    if (!account.organization) {
      throw new Error('缺少测试组织名称')
    }
    await page.getByLabel('组织名称', { exact: true }).fill(account.organization)
    await page.getByRole('button', { name: '下一步', exact: true }).click()
  }
  const enable = page.getByLabel('启用验证器', { exact: true })
  if (await enable.isVisible()) {
    await enable.check()
  }
  await page.getByText('无法扫描？手动输入密钥', { exact: true }).click()
  const secret = await page.locator('section code').innerText()
  const step = Math.floor(Date.now() / 30_000)
  await page.getByLabel('验证码', { exact: true }).fill(totp(secret, step))
  await submit(page, '/installation', 201, '完成初始化')
  const recoveryCodes = await confirmRecoveryCodes(page)
  await page.getByText('初始化和验证器绑定已完成。请等待验证码更新后登录。').waitFor()
  onSignIn?.()
  await page.getByLabel('用户名', { exact: true }).fill(account.username)
  await page.getByLabel('密码', { exact: true }).fill(account.password)
  await submit(page, '/session', 202, '登录')
  const loginStep = await enterInstallationCode(page, secret, step)
  await submit(page, '/session/verification', 200, '验证并登录')
  await page.getByRole('heading', { name: '管理概览', exact: true }).waitFor()
  return { secret, loginStep, recoveryCodes }
}
