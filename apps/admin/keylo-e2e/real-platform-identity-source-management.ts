import { randomBytes } from 'node:crypto'

import { test, type Page, type Request, type Response } from '@playwright/test'

import { readJson } from './organization-response'
import { enterInstallationCode } from './real-installation-mfa-flow'
import { requireStatus, responseFor, sameWrite } from './real-org-browser'
import {
  checkPlatformAudit,
  installPlatformSession,
  platformVerifiedWrite,
  type PlatformTestSession,
} from './real-platform-creation-flow'

const path = '/platform/identity-sources'
const route = '/platform/identity-sources'
type Source = {
  id: string
  name: string
  display_name: string
  source_type: string
  active: boolean
  connection?: {
    issuer: string
    client_id: string
    redirect_uri: string
    credential_configured: boolean
  }
}

function requireCondition(condition: unknown) {
  if (!condition) {
    throw new Error('身份源验收结果不一致')
  }
}

function drawer(page: Page) {
  return page.getByRole('dialog', { name: '身份源详情', exact: true })
}

class StageFailure extends Error {}

// 只保留固定步骤名，避免 Playwright 错误携带表单内容。
async function step<T>(name: string, action: () => Promise<T>): Promise<T> {
  try {
    return await action()
  } catch (error) {
    if (error instanceof StageFailure) {
      throw error
    }
    throw new StageFailure(name)
  }
}

// 只在失败时报告固定阶段和 HTTP 状态，不输出请求地址或正文。
async function identityEditWrite(
  session: PlatformTestSession,
  path: string,
  click: () => Promise<void>,
) {
  const { page } = session
  let stage = '首次 PUT'
  let count = 0
  let second: Response | undefined
  const isWrite = (reply: Response) =>
    reply.request().method() === 'PUT' && new URL(reply.url()).pathname === `/api/v1${path}`
  const observeResponse = (reply: Response) => {
    if (isWrite(reply)) {
      second = reply
    }
  }
  const observe = (request: Request) => {
    if (request.method() === 'PUT' && new URL(request.url()).pathname === `/api/v1${path}`) {
      count++
    }
  }
  page.on('request', observe)
  try {
    const first = await responseFor(page, 'PUT', path, click)
    stage = `首次 PUT ${first.status()}`
    requireStatus(first, 428)
    requireCondition((await readJson<{ code: string }>(first)).code === 'step_up_required')
    stage = 'PUT 428，等待验证弹窗'
    const dialog = page.getByRole('dialog', { name: '确认敏感操作', exact: true })
    await dialog.waitFor({ state: 'visible' })
    const verify = dialog.getByRole('button', { name: '完成验证', exact: true })
    await verify.waitFor({ state: 'visible' })
    requireCondition(await verify.isEnabled())
    stage = 'PUT 428，验证弹窗可操作，等待 POST'
    page.on('response', observeResponse)
    const verification = await responseFor(page, 'POST', '/session/step-up', async () => {
      session.step = await enterInstallationCode(dialog, session.secret, session.step)
      await verify.click()
    })
    stage = `PUT 428，验证弹窗可操作，POST ${verification.status()}`
    requireStatus(verification, 200)
    const result = second ?? (await page.waitForResponse(isWrite))
    stage = `PUT 428，POST 200，第二次 PUT ${result.status()}`
    requireStatus(result, 200)
    stage = 'PUT 428，POST 200，第二次 PUT 200，核对同一操作'
    requireCondition(count === 2 && sameWrite(first.request(), result.request()))
    return result
  } catch (error) {
    if (error instanceof StageFailure) {
      throw error
    }
    throw new StageFailure(stage)
  } finally {
    page.off('request', observe)
    page.off('response', observeResponse)
  }
}

// 只在内存中检查响应和界面，错误信息不得包含密钥。
async function checkPublicResponse(response: Response, secrets: string[]) {
  const body = await response.text()
  requireCondition(
    !body.includes('"client_secret"') && secrets.every((secret) => !body.includes(secret)),
  )
}

async function checkWrite(
  page: Page,
  response: Response,
  action: string,
  id: string,
  secrets: string[],
) {
  await checkPublicResponse(response, secrets)
  const operation = await checkPlatformAudit(page, action, 'identity_source', id, response)
  const audit = await page.request.get('/api/v1/platform/audit-events', {
    params: { operation_id: operation },
  })
  requireStatus(audit, 200)
  const body = await audit.text()
  requireCondition(secrets.every((secret) => !body.includes(secret)))
  const events = await readJson<{
    items: { action: string; target_id: string; result: string }[]
  }>(audit)
  requireCondition(
    events.items.some(
      (event) => event.action === action && event.target_id === id && event.result === 'success',
    ),
  )
  const receipt = await page.request.get(`/api/v1/operations/${operation}`)
  requireStatus(receipt, 200)
  const receiptBody = await receipt.text()
  requireCondition(secrets.every((secret) => !receiptBody.includes(secret)))
  return operation
}

async function openSource(page: Page, source: Source, secrets: string[]) {
  // 重新加载页面清除筛选和详情缓存，确保本次操作读取服务端详情。
  await step('重新打开身份源列表', () => page.goto(route))
  const search = page.getByRole('textbox', { name: '按名称或显示名称搜索' })
  await step('填写身份源检索条件', () => search.fill(source.name))
  const [list] = await step('按名称检索身份源', () =>
    Promise.all([
      page.waitForResponse((reply) => {
        const url = new URL(reply.url())
        return (
          reply.request().method() === 'GET' &&
          url.pathname === `/api/v1${path}` &&
          url.searchParams.get('q') === source.name
        )
      }),
      search.press('Enter'),
    ]),
  )
  await step('核对检索结果', async () => {
    requireStatus(list, 200)
    await checkPublicResponse(list, secrets)
    const result = await readJson<{ items: Source[] }>(list)
    requireCondition(
      result.items.some(
        (item) =>
          item.id === source.id && item.name === source.name && item.active === source.active,
      ),
    )
  })
  const detail = await step('打开身份源详情', () =>
    responseFor(page, 'GET', `${path}/${encodeURIComponent(source.id)}`, () =>
      page.getByRole('button', { name: `查看身份源详情 ${source.name}`, exact: true }).click(),
    ),
  )
  await step('核对身份源详情', async () => {
    requireStatus(detail, 200)
    await checkPublicResponse(detail, secrets)
    const value = await readJson<Source>(detail)
    requireCondition(
      value.id === source.id &&
        value.name === source.name &&
        value.display_name === source.display_name &&
        value.source_type === 'oidc_upstream' &&
        value.active === source.active &&
        value.connection?.credential_configured,
    )
    await drawer(page).getByText(source.id, { exact: true }).waitFor()
    await drawer(page).getByText(source.display_name, { exact: true }).waitFor()
    await drawer(page).getByText('已配置密钥', { exact: true }).waitFor()
  })
  return detail.headers().etag
}

async function createSource(session: PlatformTestSession, callback: string, secret: string) {
  const { page } = session
  const suffix = randomBytes(12).toString('hex')
  const name = `e2e-${suffix}`
  const display = `合成身份源 ${suffix}`
  const issuer = `https://issuer-${suffix}.example.test`
  const client = `client-${suffix}`
  await page.goto(route)
  await page.getByRole('button', { name: '创建身份源', exact: true }).click()
  const form = page.getByRole('dialog', { name: '创建身份源', exact: true })
  await form.getByLabel('名称', { exact: true }).fill(name)
  await form.getByLabel('显示名称', { exact: true }).fill(display)
  await form.getByLabel('发行者地址', { exact: true }).fill(issuer)
  await form.getByLabel('客户端 ID', { exact: true }).fill(client)
  requireCondition((await form.getByLabel('回调地址', { exact: true }).inputValue()) === callback)
  await form.getByLabel('客户端密钥', { exact: true }).fill(secret)
  await form.getByRole('button', { name: '创建身份源', exact: true }).click()
  await form.getByText('本次操作包含客户端密钥。', { exact: true }).waitFor()
  requireCondition(!(await form.innerText()).includes(secret))
  const response = await platformVerifiedWrite(session, 'POST', path, 201, () =>
    form.getByRole('button', { name: '确认', exact: true }).click(),
  )
  const source = await readJson<Source>(response)
  requireCondition(
    source.id &&
      source.name === name &&
      source.display_name === display &&
      source.source_type === 'oidc_upstream' &&
      !source.active &&
      source.connection?.issuer === issuer &&
      source.connection.client_id === client &&
      source.connection.redirect_uri === callback &&
      source.connection.credential_configured,
  )
  await drawer(page).getByText(source.id, { exact: true }).waitFor()
  requireCondition(!(await drawer(page).innerText()).includes(secret))
  const operation = await checkWrite(page, response, 'identity_source.create', source.id, [secret])
  await drawer(page).getByRole('button', { name: '关闭', exact: true }).click()
  return { source, operation }
}

async function editSource(
  session: PlatformTestSession,
  source: Source,
  original: string,
  rotated: string,
) {
  const { page } = session
  const etag = await openSource(page, source, [original, rotated])
  await step('核对详情版本', async () => requireCondition(/^"[0-9a-f]{64}"$/.test(etag)))
  const display = `${source.display_name} 已更新`
  await step('打开身份源编辑', () =>
    drawer(page).getByRole('button', { name: '编辑身份源', exact: true }).click(),
  )
  const form = page.getByRole('dialog', { name: '编辑身份源', exact: true })
  await step('修改显示名称', () => form.getByLabel('显示名称', { exact: true }).fill(display))
  await step('选择轮换客户端密钥', () =>
    form.getByRole('checkbox', { name: '同时轮换客户端密钥' }).check(),
  )
  await step('填写新客户端密钥', () => form.getByLabel('客户端密钥', { exact: true }).fill(rotated))
  await step('核对编辑内容', async () => {
    await form.getByRole('button', { name: '编辑身份源', exact: true }).click()
    await form.getByText('本次操作包含客户端密钥。', { exact: true }).waitFor()
    requireCondition(!(await form.innerText()).includes(rotated))
  })
  const response = await step('验证并提交身份源编辑', () =>
    identityEditWrite(session, `${path}/${encodeURIComponent(source.id)}`, () =>
      form.getByRole('button', { name: '确认', exact: true }).click(),
    ),
  )
  const updated = await step('核对编辑结果', async () => {
    const input = response.request().postDataJSON() as {
      display_name: string
      client_secret: string
    }
    requireCondition(
      response.request().headers()['if-match'] === etag &&
        response.headers().etag !== etag &&
        input.display_name === display &&
        input.client_secret === rotated,
    )
    const value = await readJson<Source>(response)
    requireCondition(
      value.id === source.id &&
        value.name === source.name &&
        !value.active &&
        value.display_name === display &&
        value.connection?.credential_configured,
    )
    await drawer(page).getByText(display, { exact: true }).waitFor()
    requireCondition(!(await drawer(page).innerText()).includes(rotated))
    return value
  })
  const operation = await step('核对编辑审计和回执', () =>
    checkWrite(page, response, 'identity_source.replace', source.id, [original, rotated]),
  )
  return { source: updated, operation }
}

async function changeStatus(session: PlatformTestSession, source: Source, secrets: string[]) {
  const { page } = session
  const active = !source.active
  const button = active ? '启用身份源' : '停用身份源'
  await drawer(page).getByRole('button', { name: button, exact: true }).click()
  const response = await platformVerifiedWrite(
    session,
    'PUT',
    `${path}/${encodeURIComponent(source.id)}/status`,
    200,
    () =>
      drawer(page)
        .getByRole('button', { name: active ? '确认启用' : '确认停用', exact: true })
        .click(),
  )
  const input = response.request().postDataJSON() as { active: boolean }
  const updated = await readJson<Source>(response)
  requireCondition(input.active === active && updated.id === source.id && updated.active === active)
  await drawer(page)
    .getByRole('button', {
      name: active ? '停用身份源' : '启用身份源',
      exact: true,
    })
    .waitFor()
  const operation = await checkWrite(
    page,
    response,
    active ? 'identity_source.enable' : 'identity_source.disable',
    source.id,
    secrets,
  )
  return { source: updated, operation }
}

test('real platform identity source creation and management', async ({ browser, baseURL }) => {
  test.skip(
    process.env.KEYLO_E2E_REAL !== '1' || process.env.KEYLO_E2E_IDENTITY_MANAGEMENT !== '1',
    '需要独立的全新平台测试环境',
  )
  test.setTimeout(600_000)
  let stage = '安装和登录'
  let context: Awaited<ReturnType<typeof installPlatformSession>>['context'] | undefined
  try {
    const installed = await installPlatformSession(browser, baseURL)
    context = installed.context
    const { session } = installed
    const bootstrap = await session.page.request.get('/api/v1/bootstrap')
    requireStatus(bootstrap, 200)
    const settings = await readJson<{ public_url: string | null }>(bootstrap)
    requireCondition(settings.public_url)
    const callback = `${new URL(settings.public_url!).origin}/v1/upstream/oidc/callback`
    const original = randomBytes(32).toString('base64url')
    const rotated = randomBytes(32).toString('base64url')
    stage = '创建停用的 OIDC 身份源并核对审计'
    const created = await createSource(session, callback, original)
    stage = '查询详情并修改显示名称和轮换密钥'
    const edited = await editSource(session, created.source, original, rotated)
    requireCondition(edited.operation !== created.operation)
    stage = '启用身份源并核对审计'
    const enabled = await changeStatus(session, edited.source, [original, rotated])
    stage = '停用身份源并核对审计'
    const disabled = await changeStatus(session, enabled.source, [original, rotated])
    requireCondition(
      new Set([created.operation, edited.operation, enabled.operation, disabled.operation]).size ===
        4,
    )
    await drawer(session.page).getByRole('button', { name: '关闭', exact: true }).click()
    stage = '重新查询停用的身份源'
    await openSource(session.page, disabled.source, [original, rotated])
  } catch (error) {
    const failed = error instanceof StageFailure ? error.message : stage
    throw new Error(`真实平台身份源验收失败，阶段：${failed}`)
  } finally {
    await context?.close()
  }
})
