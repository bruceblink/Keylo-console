import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'

import { expect, test, type Page, type Request } from '@playwright/test'

import { readJson } from './organization-response'
import {
  businessLogin,
  businessStep,
  businessWrite,
  button,
  createDictionary,
  openBusiness,
  selectBusinessOrganization,
  uniqueCode,
  withBusinessPage,
} from './real-business-browser'
import {
  assertAttachmentHeaders,
  downloadAttachment,
  expectWrittenReceipt,
} from './real-business-receipt'
import { requireStatus, responseFor } from './real-org-browser'

type Job = {
  id: string
  kind: string
  dictionary_code: string
  status: string
  result_deleted_at?: string
}

const organization = 'Keylo E2E Admin Organization'

async function exportDictionary(page: Page) {
  const path = await openBusiness(page, 'organization', 'dictionaries', '字典管理')
  const code = uniqueCode()
  await createDictionary(page, path, code)
  const search = page.getByRole('form', { name: '搜索字典' })
  await search.getByRole('searchbox', { name: '搜索字典', exact: true }).fill(code)
  const filtered = await responseFor(page, 'GET', path, () =>
    search.getByRole('button', { name: '查询', exact: true }).click(),
  )
  requireStatus(filtered, 200)
  const row = page.getByRole('row').filter({ hasText: code })
  await row.getByRole('button', { name: '查看详情', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: '导出 CSV', exact: true }).click()
  const org = path.replace(/\/dictionaries$/, '')
  const response = await businessWrite(page, 'POST', `${org}/jobs`, 202, () =>
    button(page, '确认变更').click(),
  )
  const job = await readJson<Job>(response)
  expect(job).toMatchObject({ kind: 'dictionary_csv_export', dictionary_code: code })
  expect(job.id).toBeTruthy()
  await expectWrittenReceipt(page, response)
  const jobPath = `${org}/jobs/${job.id}`
  await expect
    .poll(
      async () => {
        const detail = await page.request.get(`/api/v1${jobPath}`)
        requireStatus(detail, 200)
        return (await readJson<Job>(detail)).status
      },
      { timeout: 90_000 },
    )
    .toBe('succeeded')
  return { jobPath, org, code, id: job.id }
}

async function openJob(page: Page, jobPath: string, code: string) {
  await page.goto('/dictionaries/jobs')
  const search = page
    .getByRole('form')
    .filter({ has: page.getByRole('searchbox', { name: '搜索任务', exact: true }) })
  await search.getByRole('searchbox', { name: '搜索任务', exact: true }).fill(code)
  const query = await responseFor(page, 'GET', jobPath.replace(/\/[^/]+$/, ''), () =>
    search.getByRole('button', { name: '查询', exact: true }).click(),
  )
  requireStatus(query, 200)
  const row = page.getByRole('row').filter({ hasText: code }).filter({ hasText: '导出 CSV' })
  const response = await responseFor(page, 'GET', jobPath, () =>
    row.getByRole('button', { name: '查看详情', exact: true }).click(),
  )
  requireStatus(response, 200)
  const etag = response.headers().etag
  if (!etag || !/^"[0-9a-f]{64}"$/.test(etag)) {
    throw new Error('任务详情缺少强版本标识')
  }
  return etag
}

async function deleteResult(page: Page, jobPath: string, code: string) {
  const etag = await openJob(page, jobPath, code)
  const dialog = page.getByRole('dialog')
  const detail = await page.request.get(`/api/v1${jobPath}`)
  requireStatus(detail, 200)
  const before = await readJson<Job>(detail)
  expect(before.result_deleted_at).toBeUndefined()
  const csv = await page.request.get(`/api/v1${jobPath}/result`)
  await assertAttachmentHeaders(csv)
  const content = await csv.text()
  expect(content).toContain(code)
  const download = await businessStep(page, '核对任务结果响应并下载', () =>
    downloadAttachment(
      page,
      `${jobPath}/result`,
      () => dialog.getByRole('button', { name: '下载结果', exact: true }).click(),
      '任务结果',
    ),
  )
  const file = await download.path()
  if (!file || (await readFile(file, 'utf8')) !== content) {
    throw new Error('下载内容与导出结果不一致')
  }
  let deletes = 0
  const observe = (request: Request) => {
    if (
      request.method() === 'DELETE' &&
      new URL(request.url()).pathname === `/api/v1${jobPath}/result`
    ) {
      deletes++
    }
  }
  page.on('request', observe)
  try {
    await dialog.getByRole('button', { name: '删除导出结果', exact: true }).click()
    await dialog.getByRole('button', { name: '确认删除', exact: true }).waitFor()
    await dialog.getByRole('button', { name: '取消', exact: true }).click()
    await dialog.getByRole('button', { name: '删除导出结果', exact: true }).waitFor()
    expect(deletes).toBe(0)
  } finally {
    page.off('request', observe)
  }
  await dialog.getByRole('button', { name: '删除导出结果', exact: true }).click()
  const response = await businessWrite(page, 'DELETE', `${jobPath}/result`, 200, () =>
    dialog.getByRole('button', { name: '确认删除', exact: true }).click(),
  )
  const request = response.request()
  const headers = request.headers()
  expect(request.postData()).toBeNull()
  expect(headers['if-match']).toBe(etag)
  expect(headers['idempotency-key']).toBeTruthy()
  expect(headers['x-csrf-token']).toBeTruthy()
  const receipt = await readJson<{ id: string; result_deleted_at: string }>(response)
  expect(receipt.id).toBe(before.id)
  expect(receipt.result_deleted_at).toMatch(/Z$/)
  await expectWrittenReceipt(page, response)
  await dialog.getByText(/导出结果已删除/).waitFor()
  await expect(dialog.getByRole('button', { name: '下载结果', exact: true })).toHaveCount(0)
  const gone = await page.request.get(`/api/v1${jobPath}/result`)
  requireStatus(gone, 410)
  expect(await readJson(gone)).toMatchObject({ code: 'job_result_removed' })
  const history = await page.request.get(`/api/v1${jobPath}`)
  requireStatus(history, 200)
  expect(await readJson(history)).toEqual({
    ...before,
    result_deleted_at: receipt.result_deleted_at,
  })
  const listPath = jobPath.replace(/\/[^/]+$/, '')
  const list = await page.request.get(`/api/v1${listPath}`, { params: { q: code } })
  requireStatus(list, 200)
  const pageData = await readJson<{ items: Job[] }>(list)
  expect(pageData.items).toContainEqual({ ...before, result_deleted_at: receipt.result_deleted_at })
  const replayHeaders = {
    Origin: new URL(page.url()).origin,
    'X-CSRF-Token': headers['x-csrf-token'],
    'If-Match': etag,
    'Idempotency-Key': headers['idempotency-key'],
  }
  const replay = await page.request.delete(`/api/v1${jobPath}/result`, { headers: replayHeaders })
  requireStatus(replay, 200)
  expect(await readJson(replay)).toEqual(receipt)
  const fresh = await page.request.delete(`/api/v1${jobPath}/result`, {
    headers: {
      ...replayHeaders,
      'If-Match': history.headers().etag,
      'Idempotency-Key': randomUUID(),
    },
  })
  requireStatus(fresh, 410)
  return etag
}

test('real dictionary job result deletion', async ({ browser, baseURL }) => {
  test.setTimeout(800_000)
  let target: { jobPath: string; etag: string } | undefined
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'admin')
    await selectBusinessOrganization(page, organization)
    const job = await businessStep(page, '创建字典并等待导出完成', () => exportDictionary(page))
    const etag = await businessStep(page, '取消并确认删除导出结果', () =>
      deleteResult(page, job.jobPath, job.code),
    )
    target = { jobPath: job.jobPath, etag }
  })
  if (!target) {
    throw new Error('缺少导出任务测试状态')
  }
  const { jobPath, etag } = target
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'member')
    await selectBusinessOrganization(page, organization)
    await businessStep(page, '核对普通成员不能删除导出结果', async () => {
      const origin = new URL(page.url()).origin
      const session = await page.request.get('/api/v1/session', { headers: { Origin: origin } })
      requireStatus(session, 200)
      const { csrf_token: csrf } = await readJson<{ csrf_token: string }>(session)
      const denied = await page.request.delete(`/api/v1${jobPath}/result`, {
        headers: {
          Origin: origin,
          'X-CSRF-Token': csrf,
          'If-Match': etag,
          'Idempotency-Key': randomUUID(),
        },
      })
      requireStatus(denied, 403)
    })
  })
})
