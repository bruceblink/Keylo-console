import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'

import { expect, test, type Page, type Request, type Response } from '@playwright/test'

import { readJson } from './organization-response'
import {
  businessLogin,
  businessStep,
  selectBusinessOrganization,
  withBusinessPage,
} from './real-business-browser'
import { membersPage } from './real-org-actions'
import { required, requireStatus, responseFor } from './real-org-browser'

type Member = { id: string; name: string; status: string }
type Binding = { member_id: string; role_ids: string[]; has_protected_roles: boolean }
type VersionedBinding = { data: Binding; etag: string }

function etagOf(value: string | null) {
  if (!value || !/^"[0-9a-f]{64}"$/.test(value)) {
    throw new Error('成员角色版本无效')
  }
  return value
}

async function bindingFrom(response: Response): Promise<VersionedBinding> {
  requireStatus(response, 200)
  return {
    data: await readJson<Binding>(response),
    etag: etagOf(await response.headerValue('etag')),
  }
}

async function findMember(
  page: Page,
  response: Response,
  username: string,
  number = 1,
): Promise<Member> {
  const data = await readJson<{ items: Member[]; pagination: { total_pages: number } }>(response)
  const member = data.items.find((item) => item.name === username && item.status === 'active')
  if (member) {
    return member
  }
  if (number >= data.pagination.total_pages) {
    throw new Error('未找到测试成员')
  }
  const next = await responseFor(
    page,
    'GET',
    new URL(response.url()).pathname.replace('/api/v1', ''),
    () => page.getByRole('button', { name: '下一页', exact: true }).click(),
  )
  requireStatus(next, 200)
  return findMember(page, next, username, number + 1)
}

export async function openBinding(page: Page, username: string) {
  const members = await membersPage(page)
  const member = await findMember(page, members, username)
  const path = `${new URL(members.url()).pathname}/${encodeURIComponent(member.id)}/roles`
  const row = page.getByRole('row').filter({ hasText: username })
  const response = await responseFor(page, 'GET', path.replace('/api/v1', ''), () =>
    row.getByRole('button', { name: /管理角色/ }).click(),
  )
  const binding = await bindingFrom(response)
  expect(binding.data.member_id).toBe(member.id)
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  return { path, binding }
}

async function readBinding(page: Page, path: string): Promise<VersionedBinding> {
  const response = await page.request.get(path)
  expect(response.status()).toBe(200)
  return {
    data: await readJson<Binding>(response),
    etag: etagOf(response.headers().etag),
  }
}

/** 使用管理员当前浏览器会话。每次写入使用新操作 ID 和刚读取的版本。 */
export async function replaceRoles(page: Page, path: string, etag: string, roleIds: string[]) {
  const result = await page.evaluate(
    async ({ path, etag, roleIds, operation }) => {
      const session = await fetch('/api/v1/session', {
        credentials: 'same-origin',
        cache: 'no-store',
      })
      if (!session.ok) {
        return { status: session.status, etag: null, data: undefined }
      }
      const current = await session.json()
      const response = await fetch(path, {
        method: 'PUT',
        credentials: 'same-origin',
        mode: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': current.csrf_token,
          'If-Match': etag,
          'Idempotency-Key': operation,
        },
        body: JSON.stringify({ role_ids: roleIds }),
      })
      return {
        status: response.status,
        etag: response.headers.get('etag'),
        data: response.ok ? await response.json() : undefined,
      }
    },
    { path, etag, roleIds, operation: randomUUID() },
  )
  expect(result.status).toBe(200)
  expect(result.data?.role_ids).toEqual(roleIds)
  return etagOf(result.etag)
}

export async function restoreRoles(
  page: Page,
  path: string,
  original: VersionedBinding,
  remaining: string[] = [],
) {
  const current = await readBinding(page, path)
  if (isDeepStrictEqual(current.data.role_ids, original.data.role_ids)) {
    return
  }
  // 只恢复本测试撤销的角色，遇到其他修改时停止，避免覆盖。
  expect(current.data.role_ids).toEqual(remaining)
  expect(current.data.has_protected_roles).toBe(false)
  await replaceRoles(page, path, current.etag, original.data.role_ids)
  const restored = await readBinding(page, path)
  expect(restored.data.role_ids).toEqual(original.data.role_ids)
}

function dashboardPath(org: string, resource: 'metrics' | 'insights') {
  return `/api/v1/organizations/${org}/dashboard/${resource}`
}

export async function loadDashboard(page: Page, org: string) {
  const responses = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === dashboardPath(org, 'metrics'),
    ),
    page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === dashboardPath(org, 'insights'),
    ),
    page.goto('/setup/admin'),
  ])
  requireStatus(responses[0], 200)
  requireStatus(responses[1], 200)
  const [metrics, insights] = await Promise.all([
    readJson<{ scope: string; organization_id: string; range: string }>(responses[0]),
    readJson<{ scope: string; organization_id: string; range: string }>(responses[1]),
  ])
  for (const result of [metrics, insights]) {
    expect(result).toMatchObject({ scope: 'organization', organization_id: org, range: '30d' })
  }
  await expect(page.getByRole('heading', { name: '组织审计看板', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: '管理操作用户', exact: true })).toBeVisible()
}

async function revokeInOpenDashboard(page: Page, org: string, revoke: () => Promise<void>) {
  await revoke()
  const [denied, refreshed] = await Promise.all([
    page.waitForResponse((response) => {
      const path = new URL(response.url()).pathname
      return (
        response.request().method() === 'GET' &&
        (path === dashboardPath(org, 'metrics') || path === dashboardPath(org, 'insights')) &&
        response.status() === 403
      )
    }),
    page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === '/api/v1/session',
    ),
    page.getByRole('button', { name: '13 周', exact: true }).click(),
  ])
  requireStatus(denied, 403)
  requireStatus(refreshed, 200)
  await expect(page.getByRole('heading', { name: '组织审计看板', exact: true })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '管理操作用户', exact: true })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '热门模块 Top 5', exact: true })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '关键动态', exact: true })).toHaveCount(0)
}

async function checkDeniedRequests(page: Page, org: string) {
  const [metrics, insights] = await Promise.all([
    page.request.get(`${dashboardPath(org, 'metrics')}?range=30d`),
    page.request.get(`${dashboardPath(org, 'insights')}?range=30d`),
  ])
  expect(metrics.status()).toBe(403)
  expect(insights.status()).toBe(403)
  let requests = 0
  const watch = (request: Request) => {
    if (new URL(request.url()).pathname.includes('/dashboard/')) {
      requests++
    }
  }
  page.on('request', watch)
  try {
    const [workbench] = await Promise.all([
      page.waitForResponse(
        (response) =>
          response.request().method() === 'GET' &&
          new URL(response.url()).pathname === `/api/v1/organizations/${org}/workbench`,
      ),
      page.reload(),
    ])
    requireStatus(workbench, 200)
    await expect(page.getByRole('heading', { name: '工作台', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: '组织审计看板', exact: true })).toHaveCount(0)
    expect(requests).toBe(0)
  } finally {
    page.off('request', watch)
  }
}

async function sessionIdentity(page: Page) {
  const response = await page.request.get('/api/v1/session')
  expect(response.status()).toBe(200)
  const session = await readJson<{ user: { id: string } }>(response)
  return session.user.id
}

test('real dashboard permission revocation', async ({ browser, baseURL }) => {
  test.skip(process.env.KEYLO_E2E_AUDIT_READER !== '1', '需要隔离库的审计只读成员')
  test.setTimeout(300_000)
  await withBusinessPage(browser, baseURL, async (admin) => {
    await businessLogin(admin, 'admin')
    await selectBusinessOrganization(admin, required('KEYLO_E2E_ORGANIZATION'))
    const { path, binding } = await businessStep(admin, '读取成员角色版本', () =>
      openBinding(admin, required('KEYLO_E2E_MEMBER_USERNAME')),
    )
    expect(binding.data.has_protected_roles).toBe(false)
    expect(binding.data.role_ids).toEqual(['keylo-console-org-member'])
    const org = path.split('/')[4]
    if (!org) {
      throw new Error('缺少测试组织')
    }
    await withBusinessPage(browser, baseURL, async (member) => {
      await businessLogin(member, 'member')
      await selectBusinessOrganization(member, required('KEYLO_E2E_ORGANIZATION'))
      const identity = await sessionIdentity(member)
      await businessStep(member, '打开成员审计看板', () => loadDashboard(member, org))
      try {
        await businessStep(member, '撤销角色并清除已打开的看板', () =>
          revokeInOpenDashboard(member, org, async () => {
            const etag = await replaceRoles(admin, path, binding.etag, [])
            expect(etag).not.toBe(binding.etag)
          }),
        )
        await businessStep(member, '核对拒绝和刷新后无重复请求', () =>
          checkDeniedRequests(member, org),
        )
        expect(await sessionIdentity(member)).toBe(identity)
        await businessStep(admin, '使用新版本恢复原角色', async () => {
          await restoreRoles(admin, path, binding)
        })
        await businessStep(member, '刷新原会话并恢复看板', async () => {
          await member.goto('/setup/account')
          const session = await responseFor(member, 'GET', '/session', () =>
            member.getByRole('button', { name: '刷新会话', exact: true }).click(),
          )
          requireStatus(session, 200)
          await member.getByRole('status').filter({ hasText: '会话已刷新' }).waitFor()
          expect(await sessionIdentity(member)).toBe(identity)
          await loadDashboard(member, org)
        })
      } finally {
        await businessStep(admin, '核对并清理原角色', () => restoreRoles(admin, path, binding))
      }
    })
  })
})
