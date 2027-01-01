import { randomUUID } from 'node:crypto'

import { test, type Page, type Response } from '@playwright/test'

import { readJson } from './organization-response'
import { requireStatus, responseFor } from './real-org-browser'
import { createDomain } from './real-platform-creation'
import {
  checkPlatformAudit,
  installPlatformSession,
  platformVerifiedWrite,
  type PlatformTestSession,
} from './real-platform-creation-flow'
import { syntheticWorkloadCertificate } from './real-platform-workload-creation-certificate'

const path = '/platform/workload-identities'
const route = '/platform/certificates/workload-identities'
const dialogName = '创建工作负载身份'
const drawerName = '工作负载身份详情'
const candidatePath = '/platform/workload-identity-candidates'

type Binding = {
  id: string
  principal_id: string
  principal_type: string
  trust_domain: string
  workload_path: string
  status: string
}

function requireCondition(condition: unknown) {
  if (!condition) {
    throw new Error('工作负载验收结果不一致')
  }
}

function drawer(page: Page) {
  return page.getByRole('dialog', { name: drawerName, exact: true })
}

async function checkSuccessfulAudit(
  page: Page,
  action: string,
  targetType: string,
  id: string,
  response: Response,
) {
  const operation = await checkPlatformAudit(page, action, targetType, id, response)
  const audit = await page.request.get('/api/v1/platform/audit-events', {
    params: { operation_id: operation },
  })
  requireStatus(audit, 200)
  const events = await readJson<{
    items: { action: string; target_type: string; target_id: string; result: string }[]
  }>(audit)
  requireCondition(
    events.items.some(
      (event) =>
        event.action === action &&
        event.target_type === targetType &&
        event.target_id === id &&
        event.result === 'success',
    ),
  )
}

async function selectCandidate(page: Page, name: string, principal: string) {
  const dialog = page.getByRole('dialog', { name: dialogName, exact: true })
  await dialog.getByRole('radio', { name: '选择已有主体', exact: true }).check()
  await dialog.getByRole('searchbox', { name: '搜索主体 ID 或名称' }).fill(name)
  const [response] = await Promise.all([
    page.waitForResponse((reply) => {
      const url = new URL(reply.url())
      return (
        reply.request().method() === 'GET' &&
        url.pathname === `/api/v1${candidatePath}` &&
        url.searchParams.get('q') === name
      )
    }),
    dialog.getByRole('button', { name: '查询', exact: true }).click(),
  ])
  requireStatus(response, 200)
  const candidates = await readJson<{ items: { principal_id: string; display_name: string }[] }>(
    response,
  )
  requireCondition(
    candidates.items.some((item) => item.principal_id === principal && item.display_name === name),
  )
  await dialog.getByRole('radio', { name: new RegExp(principal) }).check()
}

// 第一次通过内存文件导入证书，第二次直接填写公开 PEM。
async function createBinding(
  session: PlatformTestSession,
  domain: string,
  workloadPath: string,
  name: string,
  existing?: string,
) {
  const { page } = session
  const certificate = await syntheticWorkloadCertificate(domain, workloadPath)
  await page.getByRole('button', { name: dialogName, exact: true }).click()
  const dialog = page.getByRole('dialog', { name: dialogName, exact: true })
  if (existing) {
    await dialog.getByLabel('公开叶证书（PEM）', { exact: true }).fill(certificate)
    await selectCandidate(page, name, existing)
  } else {
    await dialog.getByLabel('选择公开证书文件', { exact: true }).setInputFiles({
      name: 'synthetic.pem',
      mimeType: 'application/x-pem-file',
      buffer: Buffer.from(certificate),
    })
    await page.waitForFunction(() =>
      Boolean(
        (document.getElementById('keylo-workload-create-certificate') as HTMLTextAreaElement | null)
          ?.value,
      ),
    )
    await dialog.getByRole('radio', { name: '新建设备主体', exact: true }).check()
    await dialog.getByLabel('设备显示名称', { exact: true }).fill(name)
  }
  await dialog.getByRole('button', { name: dialogName, exact: true }).click()
  const response = await platformVerifiedWrite(session, 'POST', path, 201, () =>
    dialog.getByRole('button', { name: '确认', exact: true }).click(),
  )
  const submitted = response.request().postDataJSON() as {
    certificate_pem: string
    principal: { type: string; principal_id?: string; display_name?: string }
  }
  requireCondition(
    submitted.certificate_pem === certificate &&
      (existing
        ? submitted.principal.type === 'existing' && submitted.principal.principal_id === existing
        : submitted.principal.type === 'new_device' && submitted.principal.display_name === name),
  )
  const binding = await readJson<Binding>(response)
  requireCondition(
    binding.id &&
      binding.principal_id &&
      binding.principal_type === 'device' &&
      binding.trust_domain === domain &&
      binding.workload_path === workloadPath &&
      binding.status === 'active' &&
      (!existing || binding.principal_id === existing),
  )
  await drawer(page).getByText(binding.id, { exact: true }).waitFor()
  await checkSuccessfulAudit(
    page,
    'workload_identity.create',
    'workload_identity',
    binding.id,
    response,
  )
  await drawer(page).getByRole('button', { name: '关闭', exact: true }).click()
  return binding
}

async function findBinding(page: Page, binding: Binding) {
  const search = page.getByRole('searchbox', { name: '搜索绑定 ID、主体、信任域或路径' })
  await search.fill(binding.workload_path)
  const [response] = await Promise.all([
    page.waitForResponse((reply) => {
      const url = new URL(reply.url())
      return (
        reply.request().method() === 'GET' &&
        url.pathname === `/api/v1${path}` &&
        url.searchParams.get('q') === binding.workload_path
      )
    }),
    page.getByRole('button', { name: '查询', exact: true }).click(),
  ])
  requireStatus(response, 200)
  const result = await readJson<{ items: Binding[] }>(response)
  requireCondition(
    result.items.some((item) => item.id === binding.id && item.status === binding.status),
  )
  const detail = await responseFor(page, 'GET', `${path}/${encodeURIComponent(binding.id)}`, () =>
    page.getByRole('button', { name: `查看工作负载身份详情 ${binding.id}`, exact: true }).click(),
  )
  requireStatus(detail, 200)
  const value = await readJson<Binding>(detail)
  requireCondition(
    value.id === binding.id &&
      value.principal_id === binding.principal_id &&
      value.trust_domain === binding.trust_domain &&
      value.workload_path === binding.workload_path &&
      value.status === binding.status,
  )
  await drawer(page).getByText(binding.id, { exact: true }).waitFor()
  return detail
}

async function changeBinding(
  session: PlatformTestSession,
  binding: Binding,
  status: 'disabled' | 'revoked',
) {
  const { page } = session
  const detail = await findBinding(page, binding)
  const etag = detail.headers().etag
  requireCondition(etag && /^"[0-9a-f]{64}"$/.test(etag))
  const disabling = status === 'disabled'
  const action = disabling ? '停用绑定' : '撤销绑定'
  await drawer(page).getByRole('button', { name: action, exact: true }).click()
  await drawer(page).getByLabel('操作原因（可选）', { exact: true }).fill('合成工作负载验收')
  const response = await platformVerifiedWrite(
    session,
    'PUT',
    `${path}/${encodeURIComponent(binding.id)}/status`,
    200,
    () =>
      drawer(page)
        .getByRole('button', { name: disabling ? '确认停用' : '确认撤销', exact: true })
        .click(),
  )
  const updated = await readJson<Binding>(response)
  const submitted = response.request().postDataJSON() as { status: string }
  requireCondition(
    response.request().headers()['if-match'] === etag &&
      submitted.status === status &&
      updated.id === binding.id &&
      updated.principal_id === binding.principal_id &&
      updated.status === status,
  )
  await drawer(page)
    .getByText(disabling ? '已停用' : '已撤销', { exact: true })
    .waitFor()
  await checkSuccessfulAudit(
    page,
    disabling ? 'workload_identity.disable' : 'workload_identity.revoke',
    'workload_identity',
    binding.id,
    response,
  )
  await drawer(page).getByRole('button', { name: '关闭', exact: true }).click()
}

test('real platform workload creation and management', async ({ browser, baseURL }) => {
  test.skip(
    process.env.KEYLO_E2E_REAL !== '1' || process.env.KEYLO_E2E_WORKLOAD_CREATION !== '1',
    '需要独立的全新平台测试环境',
  )
  test.setTimeout(600_000)
  let stage = '安装和登录'
  let context: Awaited<ReturnType<typeof installPlatformSession>>['context'] | undefined
  try {
    const installed = await installPlatformSession(browser, baseURL)
    context = installed.context
    const { session } = installed
    const suffix = randomUUID().replaceAll('-', '')
    const domain = `e2e-${suffix}.example.test`
    const name = `e2e-device-${suffix}`
    stage = '创建信任域'
    const createdDomain = await createDomain(session, domain)
    await checkSuccessfulAudit(
      session.page,
      'trust_domain.create',
      'trust_domain',
      createdDomain.id,
      createdDomain.response,
    )
    await session.page.goto(route)
    stage = '导入公开证书并创建设备绑定'
    const first = await createBinding(session, domain, '/first', name)
    stage = '查询并停用首个绑定'
    await changeBinding(session, first, 'disabled')
    stage = '选择已有主体并创建第二个绑定'
    const second = await createBinding(session, domain, '/second', name, first.principal_id)
    stage = '查询并撤销第二个绑定'
    await changeBinding(session, second, 'revoked')
  } catch {
    throw new Error(`真实工作负载验收失败，阶段：${stage}`)
  } finally {
    await context?.close()
  }
})
