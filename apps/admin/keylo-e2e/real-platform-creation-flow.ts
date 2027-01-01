import { randomBytes, randomUUID } from 'node:crypto'

import { type Browser, type Page, type Response, type Request } from '@playwright/test'

import { readJson } from './organization-response'
import { enterInstallationCode, installAndSignIn } from './real-installation-mfa-flow'
import { newPage, requireStatus, required, responseFor, sameWrite } from './real-org-browser'

export type PlatformTestSession = { page: Page; secret: string; step: number }

/** 创建本机隔离浏览器会话。合成凭据只在本进程内使用。 */
export async function installPlatformSession(browser: Browser, baseURL: string | undefined) {
  if (!baseURL) {
    throw new Error('缺少本机测试站点')
  }
  const url = new URL(baseURL)
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    !['localhost', '127.0.0.1'].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error('测试站点必须使用无凭据的本机地址')
  }
  const credential = required('KEYLO_E2E_INSTALLATION_CREDENTIAL')
  const suffix = randomUUID().replaceAll('-', '')
  const { context, page } = await newPage(browser, url.origin)
  try {
    const { secret, loginStep } = await installAndSignIn(
      page,
      {
        credential,
        username: `admin-${suffix}`,
        password: `Aa1!${randomBytes(24).toString('base64url')}`,
        organization: `Keylo E2E ${suffix}`,
      },
      true,
    )
    return { context, session: { page, secret, step: loginStep } }
  } catch {
    await context.close()
    throw new Error('真实平台安装或登录失败')
  }
}

/** 每次写入必须先要求验证，并用相同操作 ID 和正文重试一次。 */
export async function platformVerifiedWrite(
  session: PlatformTestSession,
  method: 'POST' | 'PUT',
  path: string,
  status: number,
  click: () => Promise<void>,
): Promise<Response> {
  const { page } = session
  let count = 0
  const observe = (request: Request) => {
    if (request.method() === method && new URL(request.url()).pathname === `/api/v1${path}`) {
      count++
    }
  }
  page.on('request', observe)
  try {
    const first = await responseFor(page, method, path, click)
    requireStatus(first, 428)
    if ((await readJson<{ code: string }>(first)).code !== 'step_up_required') {
      throw new Error('复验响应类型错误')
    }
    const result = await responseFor(page, method, path, async () => {
      const dialog = page.getByRole('dialog', { name: '确认敏感操作', exact: true })
      session.step = await enterInstallationCode(dialog, session.secret, session.step)
      await dialog.getByRole('button', { name: '完成验证', exact: true }).click()
    })
    requireStatus(result, status)
    if (count !== 2 || !sameWrite(first.request(), result.request())) {
      throw new Error('复验请求与原请求不一致')
    }
    return result
  } finally {
    page.off('request', observe)
  }
}

export async function checkPlatformAudit(
  page: Page,
  action: string,
  targetType: string,
  id: string,
  response: Response,
) {
  const operation = response.request().headers()['idempotency-key']
  if (!operation) {
    throw new Error('缺少操作 ID')
  }
  const events = await page.request.get('/api/v1/platform/audit-events', {
    params: { operation_id: operation },
  })
  requireStatus(events, 200)
  const { items } = await readJson<{
    items: { action: string; target_type: string; target_id: string; operation_id: string }[]
  }>(events)
  if (
    !items.some(
      (item) =>
        item.action === action &&
        item.target_type === targetType &&
        item.target_id === id &&
        item.operation_id === operation,
    )
  ) {
    throw new Error('平台变更审计缺失')
  }
  const receipt = await page.request.get(`/api/v1/operations/${operation}`)
  requireStatus(receipt, 200)
  const result = await readJson<{ status: string; resource_id: string }>(receipt)
  if (result.status !== 'completed' || result.resource_id !== id) {
    throw new Error('平台变更回执不一致')
  }
  return operation
}
