import { randomUUID } from 'node:crypto'

import { expect, test, type Page, type Response } from '@playwright/test'

import { readJson } from './organization-response'
import { requireStatus } from './real-org-browser'
import {
  checkPlatformAudit,
  installPlatformSession,
  platformVerifiedWrite,
  type PlatformTestSession,
} from './real-platform-creation-flow'

const domains = '/platform/trust-domains'
const profiles = '/platform/certificate-profiles'

function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true })
}

export async function createDomain(session: PlatformTestSession, name: string) {
  const { page } = session
  await page.goto('/platform/certificates/trust-domains')
  await button(page, '创建信任域').click()
  const dialog = page.getByRole('dialog', { name: '创建信任域' })
  await dialog.getByLabel('信任域名', { exact: true }).fill(name)
  await dialog.getByRole('button', { name: '创建信任域' }).click()
  await expect(dialog.getByText(name, { exact: true })).toBeVisible()
  const response = await platformVerifiedWrite(session, 'POST', domains, 201, () =>
    dialog.getByRole('button', { name: '确认', exact: true }).click(),
  )
  const domain = await readJson<{ id: string; name: string; status: string }>(response)
  if (!domain.id || domain.name !== name || domain.status !== 'active') {
    throw new Error('创建信任域结果不一致')
  }
  const drawer = page.getByRole('dialog', { name: '信任域详情' })
  await expect(drawer.getByText('已启用', { exact: true })).toBeVisible()
  await drawer.getByRole('button', { name: '关闭', exact: true }).click()
  return { id: domain.id, response }
}

async function searchDomain(page: Page, name: string, id: string) {
  await page.getByRole('searchbox', { name: '搜索信任域名' }).fill(name)
  const [response] = await Promise.all([
    page.waitForResponse((reply) => {
      const url = new URL(reply.url())
      return (
        reply.request().method() === 'GET' &&
        url.pathname === `/api/v1${domains}` &&
        url.searchParams.get('q') === name
      )
    }),
    button(page, '查询').click(),
  ])
  requireStatus(response, 200)
  const row = page.getByRole('row').filter({ hasText: name })
  await expect(row.getByText('已启用', { exact: true })).toBeVisible()
  await row.getByRole('button', { name: `查看信任域详情 ${id}`, exact: true }).click()
  const drawer = page.getByRole('dialog', { name: '信任域详情' })
  await expect(drawer.getByText(name, { exact: true })).toBeVisible()
  await expect(drawer.getByText('已启用', { exact: true })).toBeVisible()
  return drawer
}

async function createProfile(session: PlatformTestSession, name: string, domain: string) {
  const { page } = session
  await page.goto('/platform/certificates/profiles')
  await button(page, '创建签发策略版本').click()
  const dialog = page.getByRole('dialog', { name: '创建签发策略版本' })
  const search = dialog.getByRole('searchbox', { name: '搜索信任域名' })
  await search.fill(domain)
  const [found] = await Promise.all([
    page.waitForResponse((reply) => {
      const url = new URL(reply.url())
      return (
        reply.request().method() === 'GET' &&
        url.pathname === `/api/v1${domains}` &&
        url.searchParams.get('q') === domain &&
        url.searchParams.get('status') === 'active'
      )
    }),
    dialog.getByRole('button', { name: '查询', exact: true }).click(),
  ])
  requireStatus(found, 200)
  await dialog.getByRole('radio', { name: domain, exact: true }).check()
  await dialog.getByLabel('名称', { exact: true }).fill(name)
  await dialog.getByLabel('版本', { exact: true }).fill('1')
  await dialog.getByRole('button', { name: '创建签发策略版本' }).click()
  await expect(dialog.getByText(domain, { exact: false })).toBeVisible()
  const response = await platformVerifiedWrite(session, 'POST', profiles, 201, () =>
    dialog.getByRole('button', { name: '确认', exact: true }).click(),
  )
  const profile = await readJson<{
    id: string
    name: string
    trust_domain: string
    status: string
    activation_available: boolean
  }>(response)
  if (
    !profile.id ||
    profile.name !== name ||
    profile.trust_domain !== domain ||
    profile.status !== 'draft' ||
    !profile.activation_available
  ) {
    throw new Error('创建策略结果不一致')
  }
  const drawer = page.getByRole('dialog', { name: '证书签发策略详情' })
  await expect(drawer.getByText('草稿', { exact: true })).toBeVisible()
  return { id: profile.id, response, drawer }
}

async function searchProfile(page: Page, name: string, id: string) {
  const search = page.getByRole('searchbox', { name: '搜索签发策略' })
  await search.fill(name)
  const [response] = await Promise.all([
    page.waitForResponse((reply) => {
      const url = new URL(reply.url())
      return (
        reply.request().method() === 'GET' &&
        url.pathname === `/api/v1${profiles}` &&
        url.searchParams.get('q') === name
      )
    }),
    button(page, '查询').click(),
  ])
  requireStatus(response, 200)
  const row = page.getByRole('row').filter({ hasText: name })
  await expect(row.getByText('草稿', { exact: true })).toBeVisible()
  await row.getByRole('button', { name: `查看证书签发策略详情 ${id}`, exact: true }).click()
  const drawer = page.getByRole('dialog', { name: '证书签发策略详情' })
  await expect(drawer.getByText('草稿', { exact: true })).toBeVisible()
  return drawer
}

async function checkAuditPage(page: Page, response: Response, label: string, id: string) {
  const operation = response.request().headers()['idempotency-key']
  if (!operation) {
    throw new Error('缺少操作 ID')
  }
  await page.goto(`/audit/platform?operation_id=${encodeURIComponent(operation)}`)
  const row = page.getByRole('row').filter({ hasText: label })
  await expect(row).toBeVisible()
  await row.getByRole('button', { name: '查看详情', exact: true }).click()
  const details = page.getByRole('dialog', { name: '审计详情' })
  await expect(details.getByText(id, { exact: false })).toBeVisible()
  await expect(details.getByText('成功', { exact: true })).toBeVisible()
  await details.getByRole('button', { name: '关闭', exact: true }).click()
}

test('real platform trust domain and certificate profile creation', async ({
  browser,
  baseURL,
}) => {
  test.skip(
    process.env.KEYLO_E2E_REAL !== '1' || process.env.KEYLO_E2E_PLATFORM_CREATION !== '1',
    '需要独立的全新平台测试环境',
  )
  test.setTimeout(600_000)
  let stage = '安装和登录'
  let context: Awaited<ReturnType<typeof installPlatformSession>>['context'] | undefined
  try {
    const installed = await installPlatformSession(browser, baseURL)
    context = installed.context
    const { session } = installed
    const { page } = session
    const suffix = randomUUID().replaceAll('-', '')
    const domain = `e2e-${suffix}.example.test`
    const profileName = `e2e-server-${suffix}`
    stage = '创建信任域'
    const created = await createDomain(session, domain)
    await checkPlatformAudit(
      page,
      'trust_domain.create',
      'trust_domain',
      created.id,
      created.response,
    )
    stage = '查询和查看信任域'
    const drawer = await searchDomain(page, domain, created.id)
    await drawer.getByRole('button', { name: '关闭', exact: true }).click()
    stage = '创建策略草稿'
    const profile = await createProfile(session, profileName, domain)
    await checkPlatformAudit(
      page,
      'certificate_profile.create',
      'certificate_profile',
      profile.id,
      profile.response,
    )
    stage = '激活策略'
    await profile.drawer.getByRole('button', { name: '关闭', exact: true }).click()
    const profileDrawer = await searchProfile(page, profileName, profile.id)
    await profileDrawer.getByRole('button', { name: '激活策略', exact: true }).click()
    const activated = await platformVerifiedWrite(
      session,
      'PUT',
      `${profiles}/${encodeURIComponent(profile.id)}/status`,
      200,
      () => profileDrawer.getByRole('button', { name: '确认激活', exact: true }).click(),
    )
    await expect(profileDrawer.getByText('已启用', { exact: true })).toBeVisible()
    await expect(profileDrawer.getByRole('button', { name: '激活策略' })).toHaveCount(0)
    await checkPlatformAudit(
      page,
      'certificate_profile.activate',
      'certificate_profile',
      profile.id,
      activated,
    )
    stage = '停用信任域'
    await page.goto('/platform/certificates/trust-domains')
    const domainDrawer = await searchDomain(page, domain, created.id)
    await domainDrawer.getByRole('button', { name: '停用信任域', exact: true }).click()
    const disabled = await platformVerifiedWrite(
      session,
      'PUT',
      `${domains}/${encodeURIComponent(created.id)}/status`,
      200,
      () => domainDrawer.getByRole('button', { name: '确认停用', exact: true }).click(),
    )
    await expect(domainDrawer.getByText('已停用', { exact: true })).toBeVisible()
    await expect(domainDrawer.getByRole('button', { name: '停用信任域' })).toHaveCount(0)
    await checkPlatformAudit(page, 'trust_domain.disable', 'trust_domain', created.id, disabled)
    stage = '核对审计页面'
    await checkAuditPage(page, created.response, '创建平台信任域', created.id)
    await checkAuditPage(page, profile.response, '创建平台证书签发策略', profile.id)
    await checkAuditPage(page, activated, '激活平台证书签发策略', profile.id)
    await checkAuditPage(page, disabled, '停用平台信任域', created.id)
  } catch {
    throw new Error(`真实平台创建验收失败，阶段：${stage}`)
  } finally {
    await context?.close()
  }
})
