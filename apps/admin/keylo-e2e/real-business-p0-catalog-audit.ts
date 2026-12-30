import { expect, test, type Page } from '@playwright/test'

import { readJson } from './organization-response'
import {
  businessLogin,
  businessStep,
  selectBusinessOrganization,
  withBusinessPage,
} from './real-business-browser'
import { withScopedMember } from './real-business-p0-access'
import { required, requireStatus, responseFor } from './real-org-browser'

type Catalog = {
  dictionary_csv_export?: {
    can_create: boolean
    can_delete_result: boolean
    result_retention: string
  }
  dictionary_csv_import?: unknown
}

async function catalog(page: Page, path: string) {
  const response = await responseFor(page, 'GET', path.replace('/api/v1', ''), () =>
    page.getByRole('button', { name: '任务目录', exact: true }).click(),
  )
  requireStatus(response, 200)
  expect(await readJson<Catalog>(response)).toEqual({
    dictionary_csv_export: {
      can_create: false,
      can_delete_result: false,
      result_retention: 'manual_cleanup',
    },
  })
  const dialog = page.getByRole('dialog', { name: '任务目录' })
  await expect(dialog.getByRole('heading', { name: '导出 CSV' })).toBeVisible()
  await expect(dialog.getByRole('heading', { name: '导入 CSV' })).toHaveCount(0)
  await expect(dialog.getByText('无权创建此类任务')).toBeVisible()
  await expect(dialog.getByText('无权清理导出结果。')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
}

test('real P0 dictionary job catalog reports actual administrator capabilities', async ({
  browser,
  baseURL,
}) => {
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'admin')
    await selectBusinessOrganization(page, required('KEYLO_E2E_ORGANIZATION'))
    const sessionResponse = await page.request.get('/api/v1/session')
    requireStatus(sessionResponse, 200)
    const { active_organization_id: org } = await readJson<{ active_organization_id: string }>(
      sessionResponse,
    )
    const path = `/api/v1/organizations/${org}/jobs/catalog`
    let requests = 0
    page.on('request', (request) => {
      if (request.method() === 'GET' && new URL(request.url()).pathname === path) {
        requests++
      }
    })
    await page.goto('/organization/dictionary-jobs')
    await expect(page.getByRole('heading', { name: '字典导入导出任务' })).toBeVisible()
    expect(requests).toBe(0)
    const response = await responseFor(page, 'GET', path.replace('/api/v1', ''), () =>
      page.getByRole('button', { name: '任务目录', exact: true }).click(),
    )
    requireStatus(response, 200)
    expect(await readJson<Catalog>(response)).toEqual({
      dictionary_csv_export: {
        can_create: true,
        can_delete_result: true,
        result_retention: 'manual_cleanup',
      },
      dictionary_csv_import: { can_create: true, result_retention: 'no_export_result' },
    })
    const dialog = page.getByRole('dialog', { name: '任务目录' })
    await expect(dialog.getByRole('heading', { name: '导出 CSV' })).toBeVisible()
    await expect(dialog.getByRole('heading', { name: '导入 CSV' })).toBeVisible()
    await expect(dialog.getByText('导出结果不会自动清理。', { exact: false })).toBeVisible()
    await expect(dialog.getByText('导入不生成可下载结果。', { exact: false })).toBeVisible()
    await expect(dialog.getByText('有权创建此类任务')).toHaveCount(2)
    expect(requests).toBe(1)
  })
})

test('real P0 dictionary job catalog respects current permissions', async ({
  browser,
  baseURL,
}) => {
  await withScopedMember(browser, baseURL, ['导出字典'], async (page, org, access) => {
    const path = `/api/v1/organizations/${org}/jobs/catalog`
    await businessStep(page, '初始任务目录拒绝', async () => {
      requireStatus(await page.request.get(path), 403)
    })
    await businessStep(page, '授权后目录只返回可见导出类型', async () => {
      await access(true)
      await page.goto('/organization/dictionary-jobs')
      await catalog(page, path)
    })
    await businessStep(page, '撤权后重新打开目录不得展示旧数据', async () => {
      await access(false)
      const denied = await responseFor(page, 'GET', path.replace('/api/v1', ''), () =>
        page.getByRole('button', { name: '任务目录', exact: true }).click(),
      )
      requireStatus(denied, 403)
      await expect(
        page.getByRole('dialog', { name: '任务目录' }).getByRole('heading', { name: '导出 CSV' }),
      ).toHaveCount(0)
    })
    await businessStep(page, '同会话恢复授权后目录可重新查询', async () => {
      await access(true)
      await page.goto('/organization/dictionary-jobs')
      await catalog(page, path)
    })
  })
})

type AuditPage = {
  items: { action: string; result: string }[]
  pagination: { page: number; total: number }
}

async function filterAudit(page: Page, path: string, result: 'success' | 'failed') {
  await page.getByLabel('动作代码', { exact: true }).fill('role.create')
  await page.getByLabel('结果', { exact: true }).selectOption(result)
  const [response] = await Promise.all([
    page.waitForResponse((reply) => {
      const url = new URL(reply.url())
      return (
        reply.request().method() === 'GET' &&
        url.pathname === path &&
        url.searchParams.get('action') === 'role.create' &&
        url.searchParams.get('result') === result
      )
    }),
    page.getByRole('button', { name: '查询', exact: true }).click(),
  ])
  requireStatus(response, 200)
  const data = await readJson<AuditPage>(response)
  expect(data.pagination.page).toBe(1)
  expect(
    data.items.every((event) => event.action === 'role.create' && event.result === result),
  ).toBe(true)
  if (result === 'success') {
    expect(data.items.length).toBeGreaterThan(0)
    expect(data.pagination.total).toBe(data.items.length)
    await expect(page.getByRole('row').filter({ hasText: '创建组织角色' }).first()).toBeVisible()
  } else {
    expect(data.items).toHaveLength(0)
    expect(data.pagination.total).toBe(0)
    await expect(page.getByText('没有符合条件的审计记录。', { exact: true })).toBeVisible()
  }
}

test('real P0 audit action and result filters respect current permissions', async ({
  browser,
  baseURL,
}) => {
  await withScopedMember(
    browser,
    baseURL,
    ['查看组织审计', '查看组织角色'],
    async (page, org, access) => {
      const path = `/api/v1/organizations/${org}/audit-events`
      await businessStep(page, '初始审计拒绝', async () =>
        requireStatus(await page.request.get(path), 403),
      )
      await businessStep(page, '授权后按真实动作和成功结果查询', async () => {
        await access(true)
        await page.goto('/organization/audit')
        await filterAudit(page, path, 'success')
        await filterAudit(page, path, 'failed')
      })
      await businessStep(page, '恢复成功筛选并撤销审计权限', async () => {
        await filterAudit(page, path, 'success')
        await access(false)
        const denied = await responseFor(page, 'GET', path.replace('/api/v1', ''), () =>
          page.getByRole('button', { name: '查询', exact: true }).click(),
        )
        requireStatus(denied, 403)
        await expect(page.getByRole('row').filter({ hasText: '创建组织角色' })).toHaveCount(0)
      })
      await businessStep(page, '同会话恢复后重新查询', async () => {
        await access(true)
        await page.goto('/organization/audit')
        await filterAudit(page, path, 'success')
      })
    },
  )
})

test('real P0 audit filters cannot reveal role events without role read permission', async ({
  browser,
  baseURL,
}) => {
  await withScopedMember(browser, baseURL, ['查看组织审计'], async (page, org, access) => {
    const path = `/api/v1/organizations/${org}/audit-events`
    await businessStep(page, '审计专用角色不具有角色读取权限', async () => {
      await access(true)
      await page.goto('/organization/audit')
      await page.getByLabel('动作代码', { exact: true }).fill('role.create')
      await page.getByLabel('结果', { exact: true }).selectOption('success')
      const response = await responseFor(page, 'GET', path.replace('/api/v1', ''), () =>
        page.getByRole('button', { name: '查询', exact: true }).click(),
      )
      requireStatus(response, 200)
      const url = new URL(response.url())
      expect(url.searchParams.get('action')).toBe('role.create')
      expect(url.searchParams.get('result')).toBe('success')
      const data = await readJson<AuditPage>(response)
      expect(data.items).toHaveLength(0)
      expect(data.pagination.total).toBe(0)
      await expect(page.getByText('没有符合条件的审计记录。', { exact: true })).toBeVisible()
    })
  })
})
