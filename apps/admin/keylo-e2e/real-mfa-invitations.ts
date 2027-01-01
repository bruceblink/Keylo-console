import { randomBytes, randomUUID } from 'node:crypto'

import { test, type Browser, type Page } from '@playwright/test'

import { installAndSignIn } from './real-installation-mfa-flow'
import { checkInvitationHistory, sendMfaInvitation } from './real-mfa-invitation-actions'
import { requireStatus, responseFor } from './real-org-browser'
import { assertMailboxEmpty, removeInvitation, takeInvitation } from './real-org-mail'

function localOrigin(baseURL: string | undefined) {
  if (!baseURL) {
    throw new Error('缺少本机测试站点')
  }
  const url = new URL(baseURL)
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error('测试站点必须使用无凭据的本机地址')
  }
  return url.origin
}

function syntheticPassword() {
  return `Aa1!${randomBytes(24).toString('base64url')}`
}

async function guardedPage(browser: Browser, origin: string, rejected: boolean[]) {
  const context = await browser.newContext({
    baseURL: origin,
    locale: 'zh-CN',
    serviceWorkers: 'block',
  })
  context.setDefaultTimeout(60_000)
  context.setDefaultNavigationTimeout(60_000)
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (
      url.origin !== origin ||
      (url.pathname.startsWith('/api/') && !url.pathname.startsWith('/api/v1/'))
    ) {
      rejected.push(true)
      await route.abort()
    } else {
      await route.continue()
    }
  })
  return { context, page: await context.newPage() }
}

async function accept(page: Page, credential: string, username: string, password: string) {
  await page.goto('/sign-in')
  await page.getByRole('link', { name: '接受邀请', exact: true }).click()
  await page.getByLabel('邀请凭据', { exact: true }).fill(credential)
  await page.getByLabel('用户名', { exact: true }).fill(username)
  await page.getByLabel('新密码', { exact: true }).fill(password)
  const response = await responseFor(page, 'POST', '/invitations/accept', () =>
    page.getByRole('button', { name: '创建账号并加入', exact: true }).click(),
  )
  requireStatus(response, 201)
  await page.getByRole('button', { name: '登录', exact: true }).waitFor()
}

type Stage = '准备' | '安装' | '登录' | '发送邀请' | '查看已发送' | '接受邀请' | '查看已接受'

async function runInvitations(
  browser: Browser,
  origin: string,
  credential: string,
  stage: (name: Stage) => void,
) {
  const suffix = randomUUID().replaceAll('-', '')
  const email = `member-${suffix}@example.test`
  const account = {
    credential,
    username: `admin-${suffix}`,
    password: syntheticPassword(),
    organization: `Keylo E2E ${suffix}`,
  }
  const rejected: boolean[] = []
  await assertMailboxEmpty(email)
  const admin = await guardedPage(browser, origin, rejected)
  let invitation: Awaited<ReturnType<typeof takeInvitation>> | undefined
  let attempted = false
  try {
    stage('安装')
    const { secret, loginStep } = await installAndSignIn(admin.page, account, true, () =>
      stage('登录'),
    )
    stage('发送邀请')
    attempted = true
    await sendMfaInvitation(admin.page, email, account.organization, secret, loginStep)
    invitation = await takeInvitation(email)
    stage('查看已发送')
    await checkInvitationHistory(admin.page, email, 'sent')
    stage('接受邀请')
    const member = await guardedPage(browser, origin, rejected)
    try {
      await accept(member.page, invitation.credential, `member-${suffix}`, syntheticPassword())
    } finally {
      await member.context.close()
    }
    stage('查看已接受')
    await checkInvitationHistory(admin.page, email, 'accepted')
    if (rejected.length) {
      throw new Error('检测到非本机请求')
    }
  } finally {
    try {
      if (attempted) {
        invitation ??= await takeInvitation(email)
        await removeInvitation(invitation.id, email)
      }
    } finally {
      await admin.context.close()
    }
  }
}

test('real MFA installation and invitation history', async ({ browser, baseURL }) => {
  test.skip(
    process.env.KEYLO_E2E_REAL !== '1' || process.env.KEYLO_E2E_MFA_INVITATIONS !== '1',
    '需要独立的全新多组织平台 MFA 测试环境',
  )
  test.setTimeout(240_000)
  let current: Stage = '准备'
  try {
    const credential = process.env.KEYLO_E2E_INSTALLATION_CREDENTIAL
    if (!credential) {
      throw new Error('缺少初始化凭据')
    }
    await runInvitations(browser, localOrigin(baseURL), credential, (name) => {
      current = name
      process.stdout.write(`真实 MFA 邀请测试阶段：${name}\n`)
    })
  } catch {
    throw new Error(`真实 MFA 邀请测试失败，阶段：${current}`)
  }
})
