import { spawn, type ChildProcess } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'

import { type Browser } from '@playwright/test'

import { required } from './real-org-browser'

const port = 58304
const rp = `http://127.0.0.1:${port}`
export const callback = `${rp}/login/oauth2/code/keylo`

/** 密钥只通过子进程环境传入。丢弃 Spring 输出，避免认证信息进入测试日志。 */
export async function startRelyingParty(issuer: string, id: string, secret?: string) {
  const child = spawn('java', ['-jar', required('KEYLO_E2E_SPRING_JAR')], {
    env: {
      PATH: process.env.PATH,
      JAVA_HOME: process.env.JAVA_HOME,
      HOME: process.env.HOME,
      KEYLO_ISSUER: issuer,
      OIDC_CLIENT_ID: id,
      ...(secret === undefined
        ? { OIDC_CLIENT_AUTH_METHOD: 'none' }
        : { OIDC_CLIENT_SECRET: secret }),
      SERVER_PORT: String(port),
      SERVER_ADDRESS: '127.0.0.1',
    },
    stdio: 'ignore',
  })
  const state = { failed: false }
  child.once('error', () => {
    state.failed = true
  })
  async function waitForSpring(attempt: number): Promise<ChildProcess> {
    if (state.failed || child.exitCode !== null) {
      throw new Error('Spring 启动失败')
    }
    if (attempt === 120) {
      await stopRelyingParty(child)
      throw new Error('Spring 启动超时')
    }
    let ready = false
    try {
      const result = await fetch(rp, { redirect: 'manual', signal: AbortSignal.timeout(1000) })
      ready = result.status === 302
    } catch {
      ready = false
    }
    if (ready) {
      return child
    }
    await delay(500)
    return waitForSpring(attempt + 1)
  }
  return waitForSpring(0)
}

export async function stopRelyingParty(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null) {
    return
  }
  const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()))
  child.kill('SIGTERM')
  const graceful = await Promise.race([exited.then(() => true), delay(5000).then(() => false)])
  if (!graceful) {
    child.kill('SIGKILL')
    await exited
  }
}

/** 每次使用独立浏览器会话，验证授权拒绝和成功登录。 */
export async function runRelyingPartyFlow(
  browser: Browser,
  approve: boolean,
  publicClient?: { issuer: string; id: string },
) {
  const context = await browser.newContext({ locale: 'zh-CN' })
  const page = await context.newPage()
  const observed = { pkce: false, callback: false }
  if (publicClient) {
    // 只保留核验结果，不记录认证地址或回调参数。
    page.on('request', (request) => {
      const url = new URL(request.url())
      const query = url.searchParams
      if (url.origin === publicClient.issuer && url.pathname === '/v1/oidc/authorize') {
        observed.pkce =
          query.get('client_id') === publicClient.id &&
          query.get('redirect_uri') === callback &&
          query.get('code_challenge_method') === 'S256' &&
          /^[A-Za-z0-9_-]{43}$/.test(query.get('code_challenge') ?? '')
      }
      if (url.origin === rp && url.pathname === '/login/oauth2/code/keylo') {
        observed.callback = Boolean(
          query.get('state') &&
          query.get('iss') === publicClient.issuer &&
          (approve
            ? query.get('code') && !query.has('error')
            : query.get('error') === 'access_denied' && !query.has('code')),
        )
      }
    })
  }
  try {
    await page.goto(`${rp}/oauth2/authorization/keylo`)
    await page.getByLabel('用户名', { exact: true }).waitFor()
    await page.getByLabel('用户名', { exact: true }).fill(required('KEYLO_E2E_USERNAME'))
    await page.getByLabel('密码', { exact: true }).fill(required('KEYLO_E2E_PASSWORD'))
    await page.getByRole('button', { name: '登录', exact: true }).click()
    await page.getByRole('button', { name: approve ? '同意授权' : '拒绝', exact: true }).click()
    if (approve) {
      await page.waitForURL(`${rp}/`)
      const body = await page.locator('body').textContent()
      if (!body || !JSON.parse(body).sub) {
        throw new Error('Spring 未建立登录会话')
      }
    } else {
      await page.waitForURL((url) => url.origin === rp)
      const response = await page.request.get(rp, { maxRedirects: 0 })
      if (response.status() !== 302) {
        throw new Error('拒绝授权后建立了应用会话')
      }
    }
    if (publicClient && (!observed.pkce || !observed.callback)) {
      throw new Error('公开客户端的 PKCE 或回调核验失败')
    }
  } finally {
    await context.close()
  }
}

export async function verifyOldSecretRejected(issuer: string, id: string, secret: string) {
  const response = await fetch(`${issuer}/v1/oidc/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}` },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code: 'invalid',
      redirect_uri: callback,
      code_verifier: 'a'.repeat(43),
    }),
  })
  if (response.status !== 401) {
    throw new Error('旧密钥未被拒绝')
  }
}
