import { randomUUID } from 'node:crypto'

import { expect, test, type Page, type Request, type Response } from '@playwright/test'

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
import { required, requireStatus, responseFor } from './real-org-browser'

type Dictionary = {
  code: string
  name: string
  enabled: boolean
  is_public: boolean
  items: { value: string; label: string; enabled: boolean; is_public: boolean }[]
}
type Job = { id: string; dictionary_code: string; status: string }
type Scope = 'platform' | 'organization'

function strongEtag(response: Response) {
  const etag = response.headers().etag
  if (!etag || !/^"[^"\r\n]+"$/.test(etag)) {
    throw new Error('字典详情缺少强版本标识')
  }
  return etag
}

async function searchDictionary(page: Page, path: string, code: string) {
  const form = page.getByRole('form', { name: '搜索字典' })
  const input = form.getByRole('searchbox', { name: '搜索字典', exact: true })
  if ((await input.inputValue()) === code) {
    return
  }
  await input.fill(code)
  const response = await responseFor(page, 'GET', path, () =>
    form.getByRole('button', { name: '查询', exact: true }).click(),
  )
  requireStatus(response, 200)
}

async function detail(page: Page, path: string, code: string) {
  await searchDictionary(page, path, code)
  const row = page.getByRole('row').filter({ hasText: code })
  const response = await responseFor(page, 'GET', `${path}/${code}`, () =>
    row.getByRole('button', { name: '查看详情', exact: true }).click(),
  )
  requireStatus(response, 200)
  await page.getByRole('dialog').getByRole('button', { name: '编辑', exact: true }).waitFor()
  return { etag: strongEtag(response), data: await readJson<Dictionary>(response) }
}

async function writeHeaders(page: Page, etag?: string) {
  const origin = new URL(page.url()).origin
  const session = await page.request.get('/api/v1/session', { headers: { Origin: origin } })
  requireStatus(session, 200)
  const { csrf_token: csrf } = await readJson<{ csrf_token: string }>(session)
  if (!csrf) {
    throw new Error('会话缺少防伪令牌')
  }
  return {
    Origin: origin,
    'X-CSRF-Token': csrf,
    'Idempotency-Key': randomUUID(),
    ...(etag ? { 'If-Match': etag } : {}),
  }
}

async function checkEnabledRejected(page: Page, path: string, code: string, etag: string) {
  const response = await page.request.delete(`/api/v1${path}/${code}`, {
    headers: await writeHeaders(page, etag),
  })
  requireStatus(response, 409)
  expect(await readJson<{ code: string }>(response)).toMatchObject({ code: 'dictionary_enabled' })
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: '删除字典', exact: true })).toBeDisabled()
  await expect(dialog.getByText('请先停用字典，再执行删除。', { exact: true })).toBeVisible()
}

async function disableDictionary(page: Page, path: string, code: string) {
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: '编辑', exact: true }).click()
  await dialog.getByRole('checkbox', { name: '启用', exact: true }).first().uncheck()
  await dialog.getByRole('button', { name: '保存', exact: true }).click()
  await businessWrite(page, 'PUT', `${path}/${code}`, 200, () => button(page, '确认变更').click())
  await expect(dialog).toBeHidden()
}

function checkDeleteHeaders(response: Response, etag: string) {
  const request = response.request()
  const headers = request.headers()
  expect(request.postData()).toBeNull()
  expect(headers['if-match']).toBe(etag)
  expect(headers['idempotency-key']).toBeTruthy()
  expect(headers['x-csrf-token']).toBeTruthy()
}

async function cancelAndDelete(page: Page, path: string, code: string, etag: string) {
  const dialog = page.getByRole('dialog')
  const uri = `${path}/${code}`
  const noCsrf = await page.request.delete(`/api/v1${uri}`, {
    headers: {
      Origin: new URL(page.url()).origin,
      'If-Match': etag,
      'Idempotency-Key': randomUUID(),
    },
  })
  requireStatus(noCsrf, 403)
  let deletes = 0
  const observe = (request: Request) => {
    if (request.method() === 'DELETE' && new URL(request.url()).pathname === `/api/v1${uri}`) {
      deletes++
    }
  }
  page.on('request', observe)
  try {
    await dialog.getByRole('button', { name: '删除字典', exact: true }).click()
    await expect(dialog.getByText(`${code} · 合成测试字典`, { exact: true })).toBeVisible()
    await expect(
      dialog.getByText('删除后无法恢复，此编码在当前范围内不能再次使用。', { exact: true }),
    ).toBeVisible()
    await dialog.getByRole('button', { name: '取消', exact: true }).click()
    await expect(dialog.getByRole('button', { name: '删除字典', exact: true })).toBeVisible()
    expect(deletes).toBe(0)
  } finally {
    page.off('request', observe)
  }
  await dialog.getByRole('button', { name: '删除字典', exact: true }).click()
  const response = await businessWrite(page, 'DELETE', uri, 200, () =>
    dialog.getByRole('button', { name: '确认删除', exact: true }).click(),
  )
  checkDeleteHeaders(response, etag)
  expect(await readJson<{ code: string; deleted: boolean }>(response)).toEqual({
    code,
    deleted: true,
  })
  await expect(dialog).toBeHidden()
  const operationId = response.request().headers()['idempotency-key']
  await expect(
    page
      .getByText(`操作 ID · ${operationId}`, { exact: true })
      .locator('..')
      .getByRole('status')
      .filter({ hasText: '变更已完成。' }),
  ).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: code })).toHaveCount(0)
  const headers = response.request().headers()
  const csrf = headers['x-csrf-token']
  const operation = headers['idempotency-key']
  if (!csrf || !operation) {
    throw new Error('删除请求缺少防伪令牌或操作 ID')
  }
  const replay = await page.request.delete(`/api/v1${uri}`, {
    headers: {
      Origin: new URL(page.url()).origin,
      'X-CSRF-Token': csrf,
      'If-Match': etag,
      'Idempotency-Key': operation,
    },
  })
  requireStatus(replay, 200)
  expect(await readJson(replay)).toEqual({ code, deleted: true })
  requireStatus(await page.request.get(`/api/v1${uri}`), 404)
}

async function exportJob(page: Page, path: string, code: string) {
  const org = path.replace(/\/dictionaries$/, '')
  await button(page, '导出 CSV').click()
  const response = await businessWrite(page, 'POST', `${org}/jobs`, 202, () =>
    button(page, '确认变更').click(),
  )
  const job = await readJson<Job>(response)
  expect(job.dictionary_code).toBe(code)
  const jobPath = `/api/v1${org}/jobs/${job.id}`
  await expect
    .poll(
      async () => {
        const result = await page.request.get(jobPath)
        requireStatus(result, 200)
        return (await readJson<Job>(result)).status
      },
      { timeout: 90_000 },
    )
    .toBe('succeeded')
  const download = await page.request.get(`${jobPath}/result`)
  requireStatus(download, 200)
  const content = await download.text()
  expect(content).toContain(code)
  return { jobPath, content }
}

async function deniedMember(page: Page, path: string, code: string, etag: string) {
  await page.goto('/dictionaries')
  await expect(
    page.getByText('当前账号无权访问此页面。请联系组织管理员。', { exact: true }),
  ).toBeVisible()
  const response = await page.request.delete(`/api/v1${path}/${code}`, {
    headers: await writeHeaders(page, etag),
  })
  requireStatus(response, 403)
}

async function exerciseScope(
  page: Page,
  scope: Scope,
  beforeDelete?: (path: string, code: string, etag: string) => Promise<void>,
) {
  const path = await businessStep(page, '打开字典管理', () =>
    openBusiness(page, scope, 'dictionaries', '字典管理'),
  )
  const code = uniqueCode()
  await businessStep(page, '创建测试字典', () => createDictionary(page, path, code))
  const original = await businessStep(page, '读取启用字典详情', () => detail(page, path, code))
  await businessStep(page, '核对启用字典拒绝删除', () =>
    checkEnabledRejected(page, path, code, original.etag),
  )
  const exported =
    scope === 'organization'
      ? await businessStep(page, '导出并等待字典任务完成', () => exportJob(page, path, code))
      : undefined
  if (exported) {
    await page.keyboard.press('Escape')
    await detail(page, path, code)
  }
  await businessStep(page, '停用测试字典', () => disableDictionary(page, path, code))
  const disabled = await businessStep(page, '读取停用字典详情', () => detail(page, path, code))
  expect(disabled.data.enabled).toBe(false)
  expect(disabled.etag).not.toBe(original.etag)
  const stale = await page.request.delete(`/api/v1${path}/${code}`, {
    headers: await writeHeaders(page, original.etag),
  })
  requireStatus(stale, 412)
  if (beforeDelete) {
    await beforeDelete(path, code, disabled.etag)
  }
  await businessStep(page, '取消并确认删除字典', () =>
    cancelAndDelete(page, path, code, disabled.etag),
  )
  const duplicate = await page.request.post(`/api/v1${path}`, {
    headers: await writeHeaders(page),
    data: disabled.data,
  })
  requireStatus(duplicate, 409)
  expect(await readJson<{ code: string }>(duplicate)).toMatchObject({ code: 'duplicate_code' })
  if (exported) {
    const job = await page.request.get(exported.jobPath)
    requireStatus(job, 200)
    expect(await readJson<Job>(job)).toMatchObject({ dictionary_code: code, status: 'succeeded' })
    const download = await page.request.get(`${exported.jobPath}/result`)
    requireStatus(download, 200)
    expect(await download.text()).toBe(exported.content)
  }
}

test('real dictionary deletion in platform and organization scopes', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(800_000)
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'platform')
    await businessStep(page, '停用并删除平台字典', () => exerciseScope(page, 'platform'))
  })
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'admin')
    await selectBusinessOrganization(page, required('KEYLO_E2E_ORGANIZATION'))
    await businessStep(page, '停用并删除组织字典并保留导出结果', () =>
      exerciseScope(page, 'organization', async (path, code, etag) => {
        await withBusinessPage(browser, baseURL, async (member) => {
          await businessLogin(member, 'member')
          await selectBusinessOrganization(member, required('KEYLO_E2E_ORGANIZATION'))
          await businessStep(member, '核对普通成员无权删除组织字典', () =>
            deniedMember(member, path, code, etag),
          )
        })
      }),
    )
  })
})
