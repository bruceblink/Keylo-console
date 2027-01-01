import { expect, test, type Page, type Response } from '@playwright/test'

import { readJson } from './organization-response'
import {
  businessLogin,
  businessStep,
  openBusiness,
  selectBusinessOrganization,
  withBusinessPage,
} from './real-business-browser'
import { requireStatus, required } from './real-org-browser'

type DictionaryRow = { code: string; name: string; enabled: boolean; is_public: boolean }
type JobRow = { dictionary_code: string; kind: string; status: string }
type PageResult<T> = {
  items: T[]
  pagination: { page: number; page_size: number; total: number; total_pages: number }
}

// 等待与当前筛选条件一致的响应，避免把此前的分页请求当成结果。
async function filteredResponse(
  page: Page,
  path: string,
  query: Record<string, string>,
  action: () => Promise<void>,
) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (reply) => {
        const url = new URL(reply.url())
        return (
          reply.request().method() === 'GET' &&
          url.pathname === '/api/v1' + path &&
          Object.entries(query).every(([key, value]) => url.searchParams.get(key) === value)
        )
      },
      { timeout: 10000 },
    ),
    action(),
  ])
  requireStatus(response, 200)
  return response
}

async function search(
  page: Page,
  path: string,
  label: string,
  query: Record<string, string>,
  value: string,
) {
  const form = page.getByRole('form', { name: label })
  await form.getByRole('searchbox', { name: label, exact: true }).fill(value)
  return filteredResponse(page, path, { ...query, q: value, page: '1' }, () =>
    form.getByRole('button', { name: '查询', exact: true }).click(),
  )
}

async function selectFilter(
  page: Page,
  path: string,
  label: string,
  value: string,
  query: Record<string, string>,
) {
  return filteredResponse(page, path, query, () =>
    page
      .getByRole('combobox', { name: label, exact: true })
      .selectOption(value)
      .then(() => undefined),
  )
}

async function dictionaryRows(response: Response, enabled: boolean, isPublic: boolean) {
  const data = await readJson<PageResult<DictionaryRow>>(response)
  expect(data.items.length).toBeGreaterThan(0)
  expect(data.items.every((item) => item.enabled === enabled && item.is_public === isPublic)).toBe(
    true,
  )
  return data
}

async function dictionaryFilters(page: Page, scope: 'platform' | 'organization') {
  const path = await openBusiness(page, scope, 'dictionaries', '字典管理')
  const matching = await search(page, path, '搜索字典', {}, 'filter_match_')
  const first = await dictionaryRows(matching, true, true)
  expect(first.pagination.total).toBe(21)
  const second = await filteredResponse(page, path, { q: 'filter_match_', page: '2' }, () =>
    page.getByRole('button', { name: '下一页', exact: true }).click(),
  )
  const next = await dictionaryRows(second, true, true)
  expect(next.pagination.page).toBe(2)
  await expect(page.getByRole('row').filter({ hasText: next.items[0]!.code })).toBeVisible()
  const response = await search(page, path, '搜索字典', {}, 'filter_match_01')
  const data = await dictionaryRows(response, true, true)
  expect(data.items.map((item) => item.code)).toContain('filter_match_01')
  await expect(page.getByRole('row').filter({ hasText: 'filter_match_01' })).toBeVisible()
  const disabled = await selectFilter(page, path, '启用状态', 'false', {
    q: 'filter_match_01',
    enabled: 'false',
    page: '1',
  })
  expect((await readJson<PageResult<DictionaryRow>>(disabled)).items).toHaveLength(0)
  await expect(page.getByRole('row').filter({ hasText: 'filter_match_01' })).toHaveCount(0)
  const privateResult = await search(page, path, '搜索字典', { enabled: 'false' }, 'filter_other')
  const privateData = await dictionaryRows(privateResult, false, false)
  expect(privateData.items.map((item) => item.code)).toContain('filter_other')
  await expect(page.getByRole('row').filter({ hasText: 'filter_other' })).toBeVisible()
  const publicResult = await selectFilter(page, path, '公开状态', 'true', {
    q: 'filter_other',
    enabled: 'false',
    is_public: 'true',
    page: '1',
  })
  expect((await readJson<PageResult<DictionaryRow>>(publicResult)).items).toHaveLength(0)
  await expect(page.getByRole('row').filter({ hasText: 'filter_other' })).toHaveCount(0)
}

async function jobFilters(page: Page) {
  const [initial] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        /^\/api\/v1\/organizations\/[^/]+\/jobs$/.test(new URL(response.url()).pathname),
    ),
    page.goto('/dictionaries/jobs'),
  ])
  requireStatus(initial, 200)
  await page.getByRole('heading', { name: '字典导入导出任务', exact: true }).waitFor()
  const path = new URL(initial.url()).pathname.replace('/api/v1', '')
  const result = await search(page, path, '搜索任务', {}, 'filter_match_')
  const first = await readJson<PageResult<JobRow>>(result)
  expect(first.pagination.page).toBe(1)
  expect(first.pagination.total).toBe(21)
  expect(first.items.every((item) => item.dictionary_code.startsWith('filter_match_'))).toBe(true)
  await expect(page.getByRole('row').filter({ hasText: 'filter_match_' }).first()).toBeVisible()
  const second = await filteredResponse(page, path, { q: 'filter_match_', page: '2' }, () =>
    page.getByRole('button', { name: '下一页', exact: true }).click(),
  )
  const next = await readJson<PageResult<JobRow>>(second)
  expect(next.pagination.page).toBe(2)
  expect(next.items.length).toBeGreaterThan(0)
  await expect(
    page.getByRole('row').filter({ hasText: next.items[0]!.dictionary_code }).first(),
  ).toBeVisible()
  const kind = await selectFilter(page, path, '任务类型', 'dictionary_csv_export', {
    q: 'filter_match_',
    kind: 'dictionary_csv_export',
    page: '1',
  })
  const exports = await readJson<PageResult<JobRow>>(kind)
  expect(exports.items.every((item) => item.kind === 'dictionary_csv_export')).toBe(true)
  const status = await selectFilter(page, path, '任务状态', 'succeeded', {
    q: 'filter_match_',
    kind: 'dictionary_csv_export',
    status: 'succeeded',
    page: '1',
  })
  const succeeded = await readJson<PageResult<JobRow>>(status)
  expect(succeeded.items.length).toBeGreaterThan(0)
  expect(succeeded.items.every((item) => item.status === 'succeeded')).toBe(true)
  await expect(page.getByRole('row').filter({ hasText: '已成功' }).first()).toBeVisible()
  const other = await search(
    page,
    path,
    '搜索任务',
    { kind: 'dictionary_csv_export', status: 'succeeded' },
    'filter_other',
  )
  expect((await readJson<PageResult<JobRow>>(other)).items).toHaveLength(0)
  const failed = await selectFilter(page, path, '任务状态', 'failed', {
    q: 'filter_other',
    kind: 'dictionary_csv_export',
    status: 'failed',
    page: '1',
  })
  expect((await readJson<PageResult<JobRow>>(failed)).items).toHaveLength(0)
  const imported = await selectFilter(page, path, '任务类型', 'dictionary_csv_import', {
    q: 'filter_other',
    kind: 'dictionary_csv_import',
    status: 'failed',
    page: '1',
  })
  const failures = await readJson<PageResult<JobRow>>(imported)
  expect(failures.items.length).toBeGreaterThan(0)
  expect(
    failures.items.every(
      (item) =>
        item.dictionary_code === 'filter_other' &&
        item.kind === 'dictionary_csv_import' &&
        item.status === 'failed',
    ),
  ).toBe(true)
  await expect(page.getByRole('row').filter({ hasText: 'filter_other' }).first()).toBeVisible()
  const invalid = await page.request.get('/api/v1' + path + '?q=invalid%20code')
  requireStatus(invalid, 400)
}

test('real dictionary filters for platform, organization and jobs', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(300_000)
  await withBusinessPage(browser, baseURL, async (page) => {
    page.setDefaultTimeout(10000)
    page.setDefaultNavigationTimeout(15000)
    await businessLogin(page, 'platform')
    await businessStep(page, '筛选平台字典', () => dictionaryFilters(page, 'platform'))
  })
  await withBusinessPage(browser, baseURL, async (page) => {
    page.setDefaultTimeout(10000)
    page.setDefaultNavigationTimeout(15000)
    await businessLogin(page, 'admin')
    await selectBusinessOrganization(page, required('KEYLO_E2E_ORGANIZATION'))
    await businessStep(page, '筛选组织字典', () => dictionaryFilters(page, 'organization'))
    await businessStep(page, '筛选组织字典任务及分页', () => jobFilters(page))
  })
})
