import { expect, test as base } from '@playwright/test'

import { JobsContractServer } from './jobs-contract-server'
import { orgLogin } from './org-contract-ui'

const test = base.extend<{ jobsApi: JobsContractServer }>({
  jobsApi: async ({ page, baseURL }, use) => {
    const api = new JobsContractServer()
    await api.attach(page, baseURL)
    await use(api)
    expect(api.unexpected).toEqual([])
  },
})

test('job catalog shows retention and reads current permissions when reopened', async ({
  page,
  jobsApi,
}) => {
  await orgLogin(page)
  await page.goto('/organization/dictionary-jobs')
  const trigger = page.getByRole('button', { name: '任务目录' })
  const catalog = page.getByRole('dialog', { name: '任务目录' })
  await expect(trigger).toBeVisible()
  expect(jobsApi.catalogRequests).toBe(0)
  await trigger.click()
  await expect(catalog.getByRole('heading', { name: '导出 CSV' })).toBeVisible()
  await expect(catalog.getByRole('heading', { name: '导入 CSV' })).toBeVisible()
  await expect(catalog.getByText('导出结果不会自动清理。', { exact: false })).toBeVisible()
  await expect(catalog.getByText('导入不生成可下载结果。', { exact: false })).toBeVisible()
  await expect(catalog.getByText('可以在本人成功的导出任务详情中清理 CSV。')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(catalog).toHaveCount(0)
  jobsApi.permissions = ['organization.dictionaries.export']

  await trigger.click()
  await expect(catalog.getByText('无权创建此类任务')).toBeVisible()
  await expect(catalog.getByText('无权清理导出结果。')).toBeVisible()
  await expect(catalog.getByRole('heading', { name: '导入 CSV' })).toHaveCount(0)
  expect(jobsApi.catalogRequests).toBe(2)
})

test('job catalog can retry after a failed response', async ({ page, jobsApi }) => {
  jobsApi.failNextCatalog = true
  await orgLogin(page)
  await page.goto('/organization/dictionary-jobs')
  await page.getByRole('button', { name: '任务目录' }).click()
  const catalog = page.getByRole('dialog', { name: '任务目录' })
  await expect(catalog.getByRole('alert')).toBeVisible()
  await expect(catalog.getByRole('list')).toHaveCount(0)
  await catalog.getByRole('button', { name: '重试' }).click()
  await expect(catalog.getByRole('heading', { name: '导出 CSV' })).toBeVisible()
  await expect(catalog.getByRole('alert')).toHaveCount(0)
  expect(jobsApi.catalogRequests).toBe(2)
})

test('delete export content while retaining the job record', async ({ page, jobsApi }) => {
  await orgLogin(page)
  await page.goto('/organization/dictionary-jobs')
  const row = page.getByRole('row').filter({ hasText: 'ticket_type' }).filter({ hasText: '已成功' })
  await row.getByRole('button', { name: '查看详情' }).click()
  await page.getByRole('button', { name: '删除导出结果' }).click()
  await page.getByRole('button', { name: '确认删除' }).click()
  await expect(page.getByRole('status').filter({ hasText: '导出结果已删除' })).toBeVisible()
  expect(
    jobsApi.jobs.find((job) => job.id.endsWith('000000000003'))?.result_deleted_at,
  ).toBeTruthy()
  await expect(page.getByRole('button', { name: '下载结果' })).toHaveCount(0)
})

test('dictionary job filters combine with pagination and reset to the first page', async ({
  page,
  jobsApi,
}) => {
  await orgLogin(page)
  await page.goto('/organization/dictionary-jobs')
  await expect(page.getByRole('heading', { name: '字典导入导出任务' })).toBeVisible()
  await expect
    .poll(() => Object.fromEntries(jobsApi.queries.at(-1) ?? []))
    .toMatchObject({ page: '1', page_size: '20' })

  await page.getByRole('button', { name: '下一页' }).click()
  await expect.poll(() => jobsApi.queries.at(-1)?.get('page')).toBe('2')
  await page.getByRole('combobox', { name: '任务状态' }).selectOption('failed')
  await expect
    .poll(() => Object.fromEntries(jobsApi.queries.at(-1) ?? []))
    .toMatchObject({ page: '1', status: 'failed' })
  await page.getByRole('combobox', { name: '任务类型' }).selectOption('dictionary_csv_export')
  await page.getByRole('textbox', { name: '搜索任务' }).fill('  TICKET_type  ')
  await page.getByRole('button', { name: '搜索任务' }).click()

  await expect
    .poll(() => Object.fromEntries(jobsApi.queries.at(-1) ?? []))
    .toEqual({
      page: '1',
      page_size: '20',
      q: 'TICKET_type',
      status: 'failed',
      kind: 'dictionary_csv_export',
    })
  const filtered = jobsApi.responses.at(-1)?.body
  expect(filtered?.items).toHaveLength(1)
  expect(filtered?.pagination.total).toBe(filtered?.items.length)
  const row = page.getByRole('row').filter({ hasText: 'ticket_type' })
  await expect(row).toHaveCount(1)
  await expect(row).toContainText('导出 CSV')
  await expect(row).toContainText('已失败')

  await page.getByRole('button', { name: '重置筛选' }).click()
  await expect
    .poll(() => Object.fromEntries(jobsApi.queries.at(-1) ?? []))
    .toEqual({ page: '1', page_size: '20' })
})

test('job type filter only offers kinds permitted by the current session', async ({
  page,
  jobsApi,
}) => {
  jobsApi.permissions = ['organization.dictionaries.import']
  await orgLogin(page)
  await page.goto('/organization/dictionary-jobs')
  const kind = page.getByRole('combobox', { name: '任务类型' })
  await expect(kind.getByRole('option', { name: '导入 CSV' })).toHaveCount(1)
  await expect(kind.getByRole('option', { name: '导出 CSV' })).toHaveCount(0)
  await expect(page.getByRole('row').filter({ hasText: 'ticket_type' })).toHaveCount(1)
  const allowed = jobsApi.responses.at(-1)?.body
  if (!allowed) {
    throw new Error('缺少任务列表响应')
  }
  expect(allowed.items).toHaveLength(allowed.pagination.total)

  const denied = await page.evaluate(async () => {
    const response = await fetch('/api/v1/organizations/org-first/jobs?kind=dictionary_csv_export')
    return response.status
  })
  expect(denied).toBe(403)
})

test('dictionary job filters recover from a failed request without losing the selection', async ({
  page,
  jobsApi,
}) => {
  await orgLogin(page)
  await page.goto('/organization/dictionary-jobs')
  await expect(page.getByRole('row').filter({ hasText: 'ticket_type' }).first()).toBeVisible()
  jobsApi.failNextList = true
  await page.getByRole('combobox', { name: '任务状态' }).selectOption('failed')
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: 'ticket_type' })).toHaveCount(0)
  await page.getByRole('button', { name: '重试' }).click()
  await expect(page.getByRole('row').filter({ hasText: 'ticket_type' }).first()).toBeVisible()
  await expect.poll(() => jobsApi.queries.at(-1)?.get('status')).toBe('failed')
})
