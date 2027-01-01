import { expect, test as base } from '@playwright/test'

import { DictionariesContractServer } from './dictionaries-contract-server'
import { orgLogin } from './org-contract-ui'

const test = base.extend<{ dictionariesApi: DictionariesContractServer }>({
  dictionariesApi: async ({ page, baseURL }, use) => {
    const api = new DictionariesContractServer()
    await api.attach(page, baseURL)
    await use(api)
    expect(api.unexpected).toEqual([])
  },
})

test('dictionary filters combine, reset pagination, and return matching totals', async ({
  page,
  dictionariesApi,
}) => {
  await orgLogin(page)
  await page.goto('/dictionaries')
  await expect(page.getByRole('heading', { name: '字典管理' })).toBeVisible()
  await expect
    .poll(() => Object.fromEntries(dictionariesApi.queries.at(-1) ?? []))
    .toEqual({ page: '1', page_size: '20' })

  await page.getByRole('button', { name: '下一页' }).click()
  await expect.poll(() => dictionariesApi.queries.at(-1)?.get('page')).toBe('2')
  await page.getByRole('combobox', { name: '启用状态' }).selectOption('true')
  await expect
    .poll(() => Object.fromEntries(dictionariesApi.queries.at(-1) ?? []))
    .toMatchObject({ page: '1', enabled: 'true' })
  await page.getByRole('combobox', { name: '公开状态' }).selectOption('false')
  await page.getByRole('searchbox', { name: '搜索字典', exact: true }).fill('  TICKET  ')
  await page.getByRole('button', { name: '查询', exact: true }).click()

  await expect
    .poll(() => Object.fromEntries(dictionariesApi.queries.at(-1) ?? []))
    .toEqual({ page: '1', page_size: '20', q: 'TICKET', enabled: 'true', is_public: 'false' })
  const filtered = dictionariesApi.responses.at(-1)
  expect(filtered?.items.map((item) => item.code)).toEqual(['ticket_type'])
  expect(filtered?.total).toBe(filtered?.items.length)
  await expect(page.getByRole('row').filter({ hasText: 'ticket_type' })).toHaveCount(1)

  await page.getByRole('button', { name: '重置筛选' }).click()
  await expect
    .poll(() => Object.fromEntries(dictionariesApi.queries.at(-1) ?? []))
    .toEqual({ page: '1', page_size: '20' })
})

test('dictionary search rejects invalid text without requesting the API', async ({
  page,
  dictionariesApi,
}) => {
  await orgLogin(page)
  await page.goto('/dictionaries')
  await expect(page.getByRole('button', { name: '下一页' })).toBeEnabled()
  const calls = dictionariesApi.queries.length
  await page.getByRole('searchbox', { name: '搜索字典', exact: true }).fill('名'.repeat(81))
  await page.getByRole('button', { name: '查询', exact: true }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  expect(dictionariesApi.queries).toHaveLength(calls)
})

test('dictionary filters recover from a failed request without losing the selection', async ({
  page,
  dictionariesApi,
}) => {
  await orgLogin(page)
  await page.goto('/dictionaries')
  await expect(page.getByRole('row').filter({ hasText: 'ticket_type' })).toHaveCount(1)
  dictionariesApi.failNextList = true
  await page.getByRole('combobox', { name: '启用状态' }).selectOption('true')
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: 'ticket_type' })).toHaveCount(0)
  await page.getByRole('button', { name: '重试' }).click()
  await expect(page.getByRole('row').filter({ hasText: 'ticket_type' })).toHaveCount(1)
  await expect.poll(() => dictionariesApi.queries.at(-1)?.get('enabled')).toBe('true')
})
