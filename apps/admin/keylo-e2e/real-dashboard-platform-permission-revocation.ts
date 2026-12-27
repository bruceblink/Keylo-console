import { execFile } from 'node:child_process'

import { expect, test, type Page, type Request } from '@playwright/test'

import { readJson } from './organization-response'
import {
  businessLogin,
  businessStep,
  selectBusinessOrganization,
  withBusinessPage,
} from './real-business-browser'
import { readDashboard } from './real-business-platform-dashboard'
import { loadDashboard } from './real-dashboard-permission-revocation'
import { required, requireStatus, responseFor } from './real-org-browser'

type Action = 'revoke' | 'restore'
type SessionIdentity = { user: { id: string }; active_organization_id: string }

/** 仅调用隔离库专用测试入口。子进程输出和连接配置不写入测试日志。 */
async function changePlatformAudit(action: Action) {
  const cwd = required('KEYLO_E2E_KEYLO_DIR')
  const testName =
    action === 'revoke' ? 'revoke_platform_audit_fixture' : 'restore_platform_audit_fixture'
  const code = await new Promise<number>((resolve) => {
    execFile(
      'cargo',
      [
        'test',
        '--offline',
        '--locked',
        '--test',
        'real_keylo_console_business_fixture',
        testName,
        '--',
        '--ignored',
        '--exact',
      ],
      {
        cwd,
        env: { ...process.env, KEYLO_E2E_PLATFORM_AUDIT_ACTION: action },
        timeout: 120_000,
        maxBuffer: 2 * 1024 * 1024,
      },
      (error, stdout) => {
        if (error) {
          resolve(typeof error.code === 'number' ? error.code : -1)
          return
        }
        // cargo 对匹配到零项测试也会返回 0。确认专用测试确实执行。
        const executed =
          stdout.includes(`test ${testName} ... ok`) && stdout.includes('1 passed; 0 failed')
        resolve(executed ? 0 : -2)
      },
    )
  })
  if (code !== 0) {
    process.stderr.write(`平台权限测试操作失败，退出码 ${code}\n`)
    throw new Error('平台权限测试操作失败')
  }
}

function pathFor(resource: 'metrics' | 'insights' | 'login-statistics') {
  return `/api/v1/platform/dashboard/${resource}`
}

const platformHealthPath = '/api/v1/platform/dashboard/health'

async function openPlatformHealth(page: Page) {
  const summary = page.locator('summary').filter({ hasText: '健康诊断' })
  await expect(summary).toBeVisible()
  const [response] = await Promise.all([
    page.waitForResponse((r) => new URL(r.url()).pathname === platformHealthPath),
    summary.press('Enter'),
  ])
  requireStatus(response, 200)
  expect(new URL(response.url()).search).toBe('')
  expect(await readJson(response)).toMatchObject({
    scope: 'platform',
    database: 'ready',
    cache: 'disabled',
  })
  await expect(page.getByText('数据库连接', { exact: true })).toBeVisible()
  await expect(page.getByText('缓存连接', { exact: true })).toBeVisible()
}

async function sessionIdentity(page: Page): Promise<SessionIdentity> {
  const response = await page.request.get('/api/v1/session')
  expect(response.status()).toBe(200)
  const session = await readJson<SessionIdentity>(response)
  return { user: { id: session.user.id }, active_organization_id: session.active_organization_id }
}

async function platformDashboard(page: Page, org: string, action: () => Promise<unknown>) {
  await Promise.all([
    readDashboard(page, 'platform', org, '30d', action),
    page
      .waitForResponse((response) => {
        const url = new URL(response.url())
        return (
          response.request().method() === 'GET' &&
          url.pathname === pathFor('insights') &&
          url.searchParams.get('range') === '30d'
        )
      })
      .then((response) => requireStatus(response, 200)),
  ])
  await expect(page.getByRole('heading', { name: '平台审计看板', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: '查看审计记录' })).toHaveAttribute(
    'href',
    '/platform/audit',
  )
  await openPlatformHealth(page)
}

async function deniedPlatform(page: Page, org: string) {
  const week = page.getByRole('button', { name: '13 周', exact: true })
  await week.focus()
  const timeout = { timeout: 15_000 }
  const [denied, session, metrics, insights] = await Promise.all([
    page.waitForResponse((response) => {
      const path = new URL(response.url()).pathname
      return (
        response.request().method() === 'GET' &&
        (path === pathFor('metrics') || path === pathFor('insights')) &&
        response.status() === 403
      )
    }, timeout),
    page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === '/api/v1/session',
      timeout,
    ),
    page.waitForResponse((response) => {
      const url = new URL(response.url())
      return (
        response.request().method() === 'GET' &&
        url.pathname === `/api/v1/organizations/${org}/dashboard/metrics` &&
        url.searchParams.get('range') === '30d'
      )
    }, timeout),
    page.waitForResponse((response) => {
      const url = new URL(response.url())
      return (
        response.request().method() === 'GET' &&
        url.pathname === `/api/v1/organizations/${org}/dashboard/insights` &&
        url.searchParams.get('range') === '30d'
      )
    }, timeout),
    week.press('Enter'),
  ])
  requireStatus(denied, 403)
  requireStatus(session, 200)
  requireStatus(metrics, 200)
  requireStatus(insights, 200)
  await expect(page.getByRole('heading', { name: '平台审计看板', exact: true })).toHaveCount(0)
  await expect(page.getByText('数据库连接', { exact: true })).toHaveCount(0)
  await expect(page.getByText('缓存连接', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '组织审计看板', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: '查看审计记录' })).toHaveAttribute(
    'href',
    '/organization/audit',
  )
}

async function verifyDeniedEndpoints(page: Page) {
  const [metrics, insights, health, session] = await Promise.all([
    page.request.get(`${pathFor('metrics')}?range=13w`),
    page.request.get(`${pathFor('insights')}?range=13w`),
    page.request.get('/api/v1/platform/dashboard/health'),
    page.request.get('/api/v1/session'),
  ])
  expect(metrics.status()).toBe(403)
  expect(insights.status()).toBe(403)
  expect(health.status()).toBe(403)
  expect(session.status()).toBe(200)
  const identity = await readJson<{ platform_permissions: string[] }>(session)
  const loginAllowed = identity.platform_permissions.includes('platform.login_statistics.read')
  expect(identity.platform_permissions).not.toContain('platform.audit.read')
  let requests = 0
  let loginSelected = false
  const watch = (request: Request) => {
    const path = new URL(request.url()).pathname
    if (
      path.startsWith('/api/v1/platform/dashboard/') &&
      !(loginSelected && path === pathFor('login-statistics'))
    ) {
      requests++
    }
  }
  page.on('request', watch)
  try {
    await page.reload()
    await expect(page.getByRole('heading', { name: '组织审计看板', exact: true })).toBeVisible()
    const platform = page.getByRole('button', { name: '平台', exact: true })
    expect(requests).toBe(0)
    if (!loginAllowed) {
      await expect(platform).toHaveCount(0)
      return
    }
    await expect(platform).toBeVisible()
    loginSelected = true
    const login = page.waitForResponse(
      (r) => new URL(r.url()).pathname === pathFor('login-statistics'),
    )
    await platform.click()
    requireStatus(await login, 200)
    await expect(page.getByRole('heading', { name: '平台登录统计', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: '平台审计看板', exact: true })).toHaveCount(0)
    await expect(page.getByText('数据库连接', { exact: true })).toHaveCount(0)
    await expect(page.getByText('缓存连接', { exact: true })).toHaveCount(0)
    expect(requests).toBe(0)
    await page.getByRole('button', { name: '组织', exact: true }).click()
    await expect(page.getByRole('heading', { name: '组织审计看板', exact: true })).toBeVisible()
  } finally {
    page.off('request', watch)
  }
}

test('real dashboard platform permission revocation', async ({ browser, baseURL }) => {
  test.skip(process.env.KEYLO_E2E_PLATFORM_AUDIT !== '1', '需要隔离库的平台权限测试入口')
  test.setTimeout(300_000)
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'platform')
    await selectBusinessOrganization(page, required('KEYLO_E2E_ORGANIZATION'))
    const identity = await sessionIdentity(page)
    const org = identity.active_organization_id
    expect(Boolean(org)).toBe(true)
    await businessStep(page, '打开组织看板并切换平台', async () => {
      await loadDashboard(page, org)
      await platformDashboard(page, org, () =>
        page.getByRole('group', { name: '看板范围' }).getByRole('button', { name: '平台' }).click(),
      )
    })
    try {
      await businessStep(page, '撤销平台审计权限', () => changePlatformAudit('revoke'))
      await businessStep(page, '核对真实拒绝并回退组织看板', () => deniedPlatform(page, org))
      await businessStep(page, '核对平台拒绝和同一会话', async () => {
        await verifyDeniedEndpoints(page)
        expect(await sessionIdentity(page)).toEqual(identity)
      })
      await businessStep(page, '恢复平台审计权限', () => changePlatformAudit('restore'))
      await businessStep(page, '刷新会话并重新打开平台看板', async () => {
        await page.goto('/setup/account')
        const session = await responseFor(page, 'GET', '/session', () =>
          page.getByRole('button', { name: '刷新会话', exact: true }).click(),
        )
        requireStatus(session, 200)
        await page.getByRole('status').filter({ hasText: '会话已刷新' }).waitFor()
        expect(await sessionIdentity(page)).toEqual(identity)
        await loadDashboard(page, org)
        await platformDashboard(page, org, () =>
          page
            .getByRole('group', { name: '看板范围' })
            .getByRole('button', { name: '平台' })
            .click(),
        )
      })
    } finally {
      await businessStep(page, '核对并恢复平台审计权限', () => changePlatformAudit('restore'))
    }
  })
})

test('real D4 platform health permission revocation and restoration', async ({
  browser,
  baseURL,
}) => {
  test.skip(process.env.KEYLO_E2E_PLATFORM_AUDIT !== '1', '需要隔离库的平台权限测试入口')
  test.setTimeout(300_000)
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'platform')
    await selectBusinessOrganization(page, required('KEYLO_E2E_ORGANIZATION'))
    const identity = await sessionIdentity(page)
    const org = identity.active_organization_id
    await loadDashboard(page, org)
    await platformDashboard(page, org, () =>
      page.getByRole('button', { name: '平台', exact: true }).click(),
    )
    try {
      await changePlatformAudit('revoke')
      const timeout = { timeout: 15_000 }
      const [denied, session] = await Promise.all([
        page.waitForResponse(
          (r) => new URL(r.url()).pathname === platformHealthPath && r.status() === 403,
          timeout,
        ),
        page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/session', timeout),
        page.getByRole('button', { name: '刷新诊断', exact: true }).click(),
      ])
      requireStatus(denied, 403)
      requireStatus(session, 200)
      await expect(page.getByText('数据库连接', { exact: true })).toHaveCount(0)
      await expect(page.getByText('缓存连接', { exact: true })).toHaveCount(0)
      expect((await page.request.get(platformHealthPath)).status()).toBe(403)
      expect(await sessionIdentity(page)).toEqual(identity)
      await expect(page.getByRole('heading', { name: '组织审计看板', exact: true })).toBeVisible()
      await changePlatformAudit('restore')
      await page.goto('/setup/account')
      const refreshed = await responseFor(page, 'GET', '/session', () =>
        page.getByRole('button', { name: '刷新会话', exact: true }).click(),
      )
      requireStatus(refreshed, 200)
      expect(await sessionIdentity(page)).toEqual(identity)
      await loadDashboard(page, org)
      await platformDashboard(page, org, () =>
        page.getByRole('button', { name: '平台', exact: true }).click(),
      )
    } finally {
      await changePlatformAudit('restore')
    }
  })
})
