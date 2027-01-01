import { randomUUID } from 'node:crypto'

import { expect, test, type Browser, type Page } from '@playwright/test'

import { readJson } from './organization-response'
import { callback, startRelyingParty, stopRelyingParty } from './real-application-oidc-browser'
import { businessLogin, businessWrite, selectBusinessOrganization } from './real-business-browser'
import { enterInstallationCode, installAndSignIn } from './real-installation-mfa-flow'
import { enterCode, requireStatus, required, responseFor, sameWrite } from './real-org-browser'

type FreshMfa = { secret: string; step: number }

// 全新安装的密钥仅在内存中使用，每次验证等待新的验证码周期。
async function freshCode(page: Page, mfa: FreshMfa, login: boolean) {
  await page
    .getByRole('heading', { name: login ? '验证登录' : '确认敏感操作', exact: true })
    .waitFor()
  mfa.step = await enterInstallationCode(page, mfa.secret, mfa.step)
  await page.getByRole('button', { name: login ? '验证并登录' : '完成验证', exact: true }).click()
}

async function writeWithMfa(
  page: Page,
  mfa: FreshMfa | undefined,
  path: string,
  click: () => Promise<void>,
) {
  if (!mfa) {
    return businessWrite(page, 'POST', path, 201, click)
  }
  const first = await responseFor(page, 'POST', path, click)
  requireStatus(first, 428)
  if ((await readJson<{ code: string }>(first)).code !== 'step_up_required') {
    throw new Error('复验响应类型错误')
  }
  const result = await responseFor(page, 'POST', path, () => freshCode(page, mfa, false))
  if (!sameWrite(first.request(), result.request())) {
    throw new Error('复验请求与原请求不一致')
  }
  requireStatus(result, 201)
  return result
}

/** Exercise a fresh browser session through password, MFA, consent and the relying party. */
async function verifyAdministratorFlow(
  browser: Browser,
  issuer: string,
  approve: boolean,
  mfa?: FreshMfa,
) {
  const context = await browser.newContext({ locale: 'zh-CN' })
  const page = await context.newPage()
  page.setDefaultTimeout(75_000)
  const relyingParty = new URL(callback).origin
  let callbackObserved = false
  let callbackHasReferrer = false
  let consentSubmitted = false
  let stage = '打开登录页面'
  const responses: string[] = []
  page.on('response', (response) => {
    const url = new URL(response.url())
    if (url.origin === issuer && url.pathname === '/v1/oidc/consent') {
      responses.push(`consent ${response.status()}`)
    }
    if (url.origin === relyingParty && url.pathname === '/login/oauth2/code/keylo') {
      responses.push(`callback ${response.status()}`)
    }
  })
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.origin === issuer && url.pathname === '/v1/oidc/consent') {
      consentSubmitted = true
    }
    if (url.origin === relyingParty && url.pathname === '/login/oauth2/code/keylo') {
      callbackHasReferrer = Boolean(request.headers().referer)
      callbackObserved = Boolean(
        url.searchParams.get('state') &&
        url.searchParams.get('iss') === issuer &&
        (approve
          ? url.searchParams.get('code') && !url.searchParams.has('error')
          : url.searchParams.get('error') === 'access_denied' && !url.searchParams.has('code')),
      )
    }
  })
  try {
    await page.goto(`${relyingParty}/oauth2/authorization/keylo`)
    stage = '提交密码'
    await page.getByLabel('用户名', { exact: true }).fill(required('KEYLO_E2E_USERNAME'))
    await page.getByLabel('密码', { exact: true }).fill(required('KEYLO_E2E_PASSWORD'))
    const password = await responseFor(page, 'POST', '/session', () =>
      page.getByRole('button', { name: '登录', exact: true }).click(),
    )
    expect(password.status()).toBe(202)
    stage = '等待验证码页面'
    await expect(page.getByRole('heading', { name: '验证登录', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: '同意授权', exact: true })).toHaveCount(0)
    expect(consentSubmitted).toBe(false)
    expect(callbackObserved).toBe(false)

    stage = '验证双因素认证'
    const verification = await responseFor(page, 'POST', '/session/verification', () =>
      mfa ? freshCode(page, mfa, true) : enterCode(page, true),
    )
    expect(verification.status()).toBe(200)
    stage = '提交授权决定'
    await page.getByRole('button', { name: approve ? '同意授权' : '拒绝', exact: true }).click()
    await page.waitForURL((url) => url.origin === relyingParty, { timeout: 20_000 })
    stage = '核对回调'
    expect(consentSubmitted).toBe(true)
    expect(callbackObserved).toBe(true)
    expect(callbackHasReferrer).toBe(false)
    if (approve) {
      await page.waitForURL(`${relyingParty}/`)
      const body = await page.locator('body').textContent()
      expect(Boolean(body && JSON.parse(body).sub)).toBe(true)
    } else {
      const response = await page.request.get(relyingParty, { maxRedirects: 0 })
      expect(response.status()).toBe(302)
    }
  } catch {
    throw new Error(
      `管理员 OIDC ${approve ? '允许' : '拒绝'}授权在“${stage}”失败 [${responses.join(', ')}]`,
    )
  } finally {
    await context.close()
  }
}

test('real administrator OIDC requires MFA before consent', async ({ browser, baseURL }) => {
  const fresh = process.env.KEYLO_E2E_OIDC_FRESH_INSTALL === '1'
  test.skip(
    process.env.KEYLO_E2E_REAL !== '1' || (!fresh && process.env.KEYLO_E2E_OIDC_MFA !== '1'),
    '需要独立的管理员双因素测试环境',
  )
  test.setTimeout(360_000)
  if (!baseURL) {
    throw new Error('缺少本机站点')
  }
  const issuer = baseURL.replace(/\/$/, '')
  let stage = '管理员登录'
  const context = await browser.newContext({ locale: 'zh-CN', baseURL })
  const page = await context.newPage()
  let mfa: FreshMfa | undefined
  try {
    page.setDefaultTimeout(75_000)
    if (fresh) {
      const installed = await installAndSignIn(
        page,
        {
          credential: required('KEYLO_E2E_INSTALLATION_CREDENTIAL'),
          username: required('KEYLO_E2E_USERNAME'),
          password: required('KEYLO_E2E_PASSWORD'),
          organization: required('KEYLO_E2E_ORGANIZATION'),
        },
        true,
      )
      mfa = { secret: installed.secret, step: installed.loginStep }
    } else {
      await businessLogin(page, 'admin')
    }
    stage = '选择组织'
    await selectBusinessOrganization(page, required('KEYLO_E2E_ORGANIZATION'))
    const session = await page.request.get('/api/v1/session')
    const org = (await readJson<{ active_organization_id: string }>(session)).active_organization_id
    const path = `/organizations/${org}/applications`
    const clientId = `e2e-${randomUUID()}`
    stage = '创建组织应用'
    await page.goto('/organization/applications')
    await page.getByRole('button', { name: '创建应用', exact: true }).click()
    const create = page.getByRole('dialog', { name: '创建应用' })
    await create.getByLabel('应用标识').fill(clientId)
    await create.getByLabel('应用名称').fill(clientId)
    const created = await writeWithMfa(page, mfa, path, () =>
      create.getByRole('button', { name: '创建应用' }).click(),
    )
    const app = await readJson<{ id: string }>(created)
    stage = '注册 OIDC 客户端'
    await page
      .getByRole('dialog', { name: '应用详情' })
      .getByRole('button', { name: 'OIDC 接入向导' })
      .click()
    const wizard = page.getByRole('dialog', { name: 'OIDC 接入向导' })
    await wizard.getByLabel('客户端 ID').fill(clientId)
    await wizard.getByLabel('客户端类型').selectOption('public')
    await wizard.getByLabel('回调地址').fill(callback)
    const registered = await writeWithMfa(page, mfa, `${path}/${app.id}/oidc-client`, () =>
      wizard.getByRole('button', { name: '创建客户端' }).click(),
    )
    const result = await readJson<{ client: { client_type: string } }>(registered)
    expect(result.client.client_type).toBe('public')
    await wizard.getByRole('button', { name: '保存配置' }).waitFor()
    stage = '启动 Spring 客户端'
    const relyingParty = await startRelyingParty(issuer, clientId)
    try {
      stage = '拒绝授权'
      await verifyAdministratorFlow(browser, issuer, false, mfa)
      stage = '允许授权'
      await verifyAdministratorFlow(browser, issuer, true, mfa)
    } finally {
      await stopRelyingParty(relyingParty)
    }
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('管理员 OIDC ')) {
      throw error
    }
    throw new Error(`管理员 OIDC 验收在“${stage}”失败`)
  } finally {
    await context.close()
  }
})
