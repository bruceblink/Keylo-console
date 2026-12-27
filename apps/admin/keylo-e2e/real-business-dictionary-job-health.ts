import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test, type Page, type TestInfo } from '@playwright/test'

import { readJson } from './organization-response'
import {
  businessLogin,
  businessStep,
  selectBusinessOrganization,
  withBusinessPage,
} from './real-business-browser'
import { openBinding, replaceRoles, restoreRoles } from './real-dashboard-permission-revocation'
import { required, requireStatus } from './real-org-browser'

type FailureReasons = {
  source_changed: number
  permission_denied: number
  attempts_exhausted: number
  invalid_import_file: number
}

type Counts = {
  total: number
  queued: number
  running: number
  succeeded: number
  failed: number
  cancelled: number
  success_rate: number | null
  failure_reasons: FailureReasons
}

type Health = {
  scope: 'organization'
  organization_id: string
  range: '7d' | '30d' | '13w'
  basis: 'recorded_dictionary_jobs'
  coverage: 'unknown'
  current: { import: Counts; export: Counts } | null
  previous: { import: Counts; export: Counts } | null
}

function path(organization: string) {
  return `/api/v1/organizations/${organization}/dashboard/dictionary-job-health`
}

async function organizationId(page: Parameters<typeof selectBusinessOrganization>[0]) {
  await selectBusinessOrganization(page, required('KEYLO_E2E_ORGANIZATION'))
  const id = await page.getByLabel('当前组织', { exact: true }).inputValue()
  if (!id) {
    throw new Error('缺少测试组织')
  }
  return id
}

async function healthFor(
  page: Parameters<typeof organizationId>[0],
  organization: string,
  range: Health['range'],
) {
  const response = await page.request.get(`${path(organization)}?range=${range}`)
  requireStatus(response, 200)
  const data = await readJson<Health>(response)
  expect(data).toMatchObject({
    scope: 'organization',
    organization_id: organization,
    range,
    basis: 'recorded_dictionary_jobs',
    coverage: 'unknown',
  })
  return data
}

async function waitForRange(
  page: Parameters<typeof organizationId>[0],
  organization: string,
  range: Health['range'],
  action: () => Promise<unknown>,
) {
  const [response] = await Promise.all([
    page.waitForResponse((item) => {
      const url = new URL(item.url())
      return (
        item.request().method() === 'GET' &&
        url.pathname === path(organization) &&
        url.searchParams.get('range') === range
      )
    }),
    action(),
  ])
  requireStatus(response, 200)
  return readJson<Health>(response)
}

async function checkTableValue(
  page: Parameters<typeof organizationId>[0],
  tableName: string,
  rowName: string,
  value: string,
) {
  const table = page.getByRole('table', { name: tableName, exact: true })
  await expect(table).toBeVisible()
  await expect(
    table
      .getByRole('rowheader', { name: rowName, exact: true })
      .locator('..')
      .getByRole('cell')
      .first(),
  ).toHaveText(value)
}

function checkHealthData(data: Health) {
  expect(data.current?.export).toMatchObject({
    total: 3,
    queued: 0,
    running: 0,
    succeeded: 1,
    failed: 1,
    cancelled: 1,
    success_rate: 0.5,
    failure_reasons: {
      source_changed: 1,
      permission_denied: 0,
      attempts_exhausted: 0,
      invalid_import_file: 0,
    },
  })
  expect(data.current?.import).toMatchObject({
    total: 1,
    queued: 0,
    running: 0,
    succeeded: 0,
    failed: 1,
    cancelled: 0,
    success_rate: 0,
    failure_reasons: {
      source_changed: 0,
      permission_denied: 0,
      attempts_exhausted: 0,
      invalid_import_file: 1,
    },
  })
}

async function checkHealthPage(page: Page) {
  await page.goto('/setup/admin')
  await expect(page.getByRole('heading', { name: '字典任务健康', exact: true })).toBeVisible()
  await checkTableValue(page, '字典导出任务', '任务总数', '3')
  await checkTableValue(page, '字典导出任务', '计入任务数（成功与失败）', '2')
  await checkTableValue(page, '字典导出任务', '成功率', '50%')
  await checkTableValue(page, '字典导出任务', '已取消', '1')
  await checkTableValue(page, '字典导入任务', '成功率', '0%')
  await checkTableValue(page, '字典导入任务', '失败原因 · 导入文件无效', '1')
  await expect(page.getByRole('heading', { name: '组织审计看板', exact: true })).toHaveCount(0)
}

async function checkJobAccessDenied(member: Page, admin: Page, organization: string) {
  const jobs = `/api/v1/organizations/${organization}/jobs`
  const list = await admin.request.get(jobs)
  requireStatus(list, 200)
  const data = await readJson<{ items: { id: string; kind: string; status: string }[] }>(list)
  const completed = data.items.find(
    (job) => job.kind === 'dictionary_csv_export' && job.status === 'succeeded',
  )
  expect(completed).toBeDefined()
  if (!completed) {
    throw new Error('缺少管理员已完成的测试导出任务')
  }
  const job = `${jobs}/${encodeURIComponent(completed.id)}`
  await Promise.all(
    [jobs, job, `${job}/result`].map(async (uri) => {
      const denied = await member.request.get(uri)
      requireStatus(denied, 403)
      expect(await readJson<{ code: string }>(denied)).toMatchObject({ code: 'permission_denied' })
    }),
  )
}

async function screenshotHealth(page: Page, info: TestInfo) {
  await mkdir(info.project.outputDir, { recursive: true })
  const path = join(info.project.outputDir, 'd3-dictionary-job-health.png')
  await page.screenshot({ path, fullPage: true })
  await info.attach('字典任务健康', { path, contentType: 'image/png' })
}

test('real dictionary job health data, ranges, revoke, restore, and keyboard access', async ({
  browser,
  baseURL,
}, info) => {
  test.skip(
    process.env.KEYLO_E2E_DICTIONARY_HEALTH_READER !== '1',
    'requires the isolated dictionary health read-only member fixture',
  )
  test.setTimeout(300_000)
  await withBusinessPage(browser, baseURL, async (member) => {
    await businessLogin(member, 'member')
    const organization = await businessStep(member, '选择字典统计测试组织', () =>
      organizationId(member),
    )
    let data = await businessStep(member, '核对字典任务汇总响应', async () => {
      const result = await healthFor(member, organization, '30d')
      checkHealthData(result)
      return result
    })
    await businessStep(member, '核对字典健康页面与本期表格', () => checkHealthPage(member))

    const week = member.getByRole('button', { name: '7 天', exact: true })
    await week.focus()
    data = await waitForRange(member, organization, '7d', () => week.press('Enter'))
    expect(data.current?.export.total).toBe(3)
    const quarter = member.getByRole('button', { name: '13 周', exact: true })
    data = await waitForRange(member, organization, '13w', () => quarter.click())
    expect(data.range).toBe('13w')

    await screenshotHealth(member, info)
    const username = required('KEYLO_E2E_MEMBER_USERNAME')
    await withBusinessPage(browser, baseURL, async (admin) => {
      await businessLogin(admin, 'admin')
      await selectBusinessOrganization(admin, required('KEYLO_E2E_ORGANIZATION'))
      await businessStep(member, '核对只读统计权限拒绝任务详情和结果', () =>
        checkJobAccessDenied(member, admin, organization),
      )
      const { path: bindingPath, binding } = await openBinding(admin, username)
      expect(binding.data.role_ids).toEqual(['keylo-console-org-member'])
      expect(binding.data.has_protected_roles).toBe(false)
      try {
        await replaceRoles(admin, bindingPath, binding.etag, [])
        const [denied, session] = await Promise.all([
          member.waitForResponse(
            (response) =>
              new URL(response.url()).pathname === path(organization) && response.status() === 403,
          ),
          member.waitForResponse(
            (response) => new URL(response.url()).pathname === '/api/v1/session',
          ),
          member.getByRole('button', { name: '30 天', exact: true }).click(),
        ])
        requireStatus(denied, 403)
        requireStatus(session, 200)
        await expect(member.getByRole('table', { name: '字典导入任务' })).toHaveCount(0)
        await expect(member.getByRole('table', { name: '字典导出任务' })).toHaveCount(0)

        const deniedRead = await member.request.get(`${path(organization)}?range=30d`)
        requireStatus(deniedRead, 403)
        await restoreRoles(admin, bindingPath, binding)
        const refreshed = member.waitForResponse(
          (response) => new URL(response.url()).pathname === '/api/v1/session',
        )
        await member.getByRole('button', { name: '刷新会话', exact: true }).click()
        requireStatus(await refreshed, 200)
        await expect(member.getByRole('table', { name: '字典导入任务' })).toBeVisible()
        await checkTableValue(member, '字典导出任务', '任务总数', '3')
      } finally {
        await restoreRoles(admin, bindingPath, binding)
      }
    })
  })
})
