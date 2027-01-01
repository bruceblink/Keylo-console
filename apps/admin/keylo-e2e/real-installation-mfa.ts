import { createHmac } from 'node:crypto'

import { test, type Page } from '@playwright/test'

function required(name: string) {
  const value = process.env[name]
  if (!value) {
    throw new Error(`缺少 ${name}`)
  }
  return value
}

// 测试仅在内存中解码向导生成的 Base32 密钥，按 30 秒周期计算验证码。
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

test('real installation and MFA login', async ({ page }) => {
  test.skip(process.env.KEYLO_E2E_MFA_INSTALLATION !== '1', '需要独立的全新 MFA 安装环境')
  test.setTimeout(120_000)
  try {
    await page.goto('/setup')
    await page
      .getByLabel('初始化凭据', { exact: true })
      .fill(required('KEYLO_E2E_INSTALLATION_CREDENTIAL'))
    await page.getByRole('button', { name: '下一步', exact: true }).click()
    await page.getByLabel('管理员用户名', { exact: true }).fill(required('KEYLO_E2E_USERNAME'))
    await page.getByLabel('管理员密码', { exact: true }).fill(required('KEYLO_E2E_PASSWORD'))
    await page.getByRole('button', { name: '下一步', exact: true }).click()
    if (await page.getByLabel('组织名称', { exact: true }).isVisible()) {
      await page.getByLabel('组织名称', { exact: true }).fill(required('KEYLO_E2E_ORGANIZATION'))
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
    await page.getByText('初始化和验证器绑定已完成。请等待验证码更新后登录。').waitFor()
    const delay = (step + 1) * 30_000 - Date.now() + 1000
    if (delay > 0) {
      await page.waitForTimeout(delay)
    }
    await page.getByLabel('用户名', { exact: true }).fill(required('KEYLO_E2E_USERNAME'))
    await page.getByLabel('密码', { exact: true }).fill(required('KEYLO_E2E_PASSWORD'))
    await submit(page, '/session', 202, '登录')
    await page
      .getByLabel('验证码', { exact: true })
      .fill(totp(secret, Math.floor(Date.now() / 30_000)))
    await submit(page, '/session/verification', 200, '验证并登录')
    await page.getByRole('heading', { name: '管理概览', exact: true }).waitFor()
  } catch {
    throw new Error('真实安装与验证器登录流程失败')
  }
})
