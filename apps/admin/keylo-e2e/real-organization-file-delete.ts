import { readFile } from 'node:fs/promises'

import { test, type Page, type Request, type Response } from '@playwright/test'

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
import { requireStatus, responseFor } from './real-org-browser'

const organization = 'Keylo E2E Admin Organization'

type FileRecord = { id: string; name: string }

function fileRow(page: Page, name: string) {
  return page.getByRole('row').filter({ hasText: name })
}

async function successNotice(page: Page, response: Response, closeDialog = true) {
  const id = response.request().headers()['idempotency-key']
  if (!id) {
    throw new Error('操作请求缺少 ID')
  }
  if (closeDialog) {
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
  }
  await page
    .locator('section:has(> p[role="status"])')
    .filter({ hasText: id })
    .getByRole('status')
    .filter({ hasText: '变更已完成。' })
    .waitFor()
}

async function upload(page: Page, files: string, name: string, content: string) {
  await button(page, '上传文件').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('文件', { exact: true }).setInputFiles({
    name,
    mimeType: 'text/csv',
    buffer: Buffer.from(content),
  })
  const response = await businessWrite(page, 'POST', files, 201, () =>
    dialog.getByRole('button', { name: '上传文件', exact: true }).click(),
  )
  const file = await readJson<FileRecord>(response)
  if (!file.id || file.name !== name) {
    throw new Error('上传结果与测试文件不一致')
  }
  await successNotice(page, response)
  await fileRow(page, name).waitFor()
  return file
}

async function details(page: Page, files: string, file: FileRecord) {
  const response = await responseFor(page, 'GET', `${files}/${file.id}`, () =>
    fileRow(page, file.name).getByRole('button', { name: '查看详情', exact: true }).click(),
  )
  requireStatus(response, 200)
  const etag = response.headers().etag
  if (!etag || !/^"[^"\r\n]+"$/.test(etag)) {
    throw new Error('文件详情缺少强版本标识')
  }
  await page.getByRole('dialog').getByRole('button', { name: '删除文件', exact: true }).waitFor()
  return etag
}

function checkDeleteRequest(response: Response, etag: string) {
  const request = response.request()
  const headers = request.headers()
  if (
    request.postData() !== null ||
    headers['if-match'] !== etag ||
    !headers['idempotency-key'] ||
    !headers['x-csrf-token']
  ) {
    throw new Error('删除请求缺少版本、防伪令牌或操作 ID，或包含正文')
  }
}

async function cancelAndDelete(page: Page, files: string, file: FileRecord) {
  const etag = await details(page, files, file)
  const dialog = page.getByRole('dialog')
  const path = `${files}/${file.id}`
  const noCsrf = await page.request.delete(`/api/v1${path}`, {
    headers: {
      Origin: new URL(page.url()).origin,
      'If-Match': etag,
      'Idempotency-Key': uniqueCode(),
    },
  })
  requireStatus(noCsrf, 403)
  let deletes = 0
  const observe = (request: Request) => {
    if (request.method() === 'DELETE' && new URL(request.url()).pathname === `/api/v1${path}`) {
      deletes++
    }
  }
  page.on('request', observe)
  try {
    await dialog.getByRole('button', { name: '删除文件', exact: true }).click()
    await dialog.getByRole('button', { name: '确认删除', exact: true }).waitFor()
    await dialog.getByRole('button', { name: '取消', exact: true }).click()
    await dialog.getByRole('button', { name: '删除文件', exact: true }).waitFor()
    if (deletes) {
      throw new Error('取消操作发送了删除请求')
    }
  } finally {
    page.off('request', observe)
  }
  if (!(await dialog.isVisible())) {
    await details(page, files, file)
  }
  await dialog.getByRole('button', { name: '删除文件', exact: true }).click()
  const response = await businessWrite(page, 'DELETE', path, 200, () =>
    dialog.getByRole('button', { name: '确认删除', exact: true }).click(),
  )
  checkDeleteRequest(response, etag)
  const result = await readJson<{ id: string; deleted: boolean }>(response)
  if (result.id !== file.id || result.deleted !== true) {
    throw new Error('删除回执与测试文件不一致')
  }
  await successNotice(page, response)
  await fileRow(page, file.name).waitFor({ state: 'detached' })
  const origin = new URL(page.url()).origin
  const headers = response.request().headers()
  const replay = await page.request.delete(`/api/v1${path}`, {
    headers: {
      Origin: origin,
      'X-CSRF-Token': headers['x-csrf-token'],
      'If-Match': headers['if-match'],
      'Idempotency-Key': headers['idempotency-key'],
    },
  })
  requireStatus(replay, 200)
  const replayed = await readJson<{ id: string; deleted: boolean }>(replay)
  if (replayed.id !== result.id || replayed.deleted !== result.deleted) {
    throw new Error('重复删除未返回原操作回执')
  }
  const missingFiles = await Promise.all(
    ['', '/content'].map((suffix) =>
      page.request.get(`/api/v1${path}${suffix}`, { headers: { Origin: origin } }),
    ),
  )
  for (const missing of missingFiles) {
    requireStatus(missing, 404)
  }
}

async function createLinkedFile(page: Page, files: string) {
  const code = uniqueCode()
  const dictionaries = await openBusiness(page, 'organization', 'dictionaries', '字典管理')
  await createDictionary(page, dictionaries, code)
  await openBusiness(page, 'organization', 'files', '文件管理')
  const csv =
    'dictionary_code,dictionary_name,dictionary_enabled,dictionary_public,position,value,label,enabled,is_public\n' +
    `${code},合成导入字典,true,false,1,imported,合成导入选项,true,true\n`
  const file = await upload(page, files, `${code}.csv`, csv)
  const org = files.replace(/\/files$/, '')
  await openBusiness(page, 'organization', 'dictionaries', '字典管理')
  const search = page.getByRole('form', { name: '搜索字典' })
  await search.getByRole('searchbox', { name: '搜索字典', exact: true }).fill(code)
  const result = await responseFor(page, 'GET', dictionaries, () =>
    search.getByRole('button', { name: '查询', exact: true }).click(),
  )
  requireStatus(result, 200)
  const row = page.getByRole('row').filter({ hasText: code })
  await row.getByRole('button', { name: '查看详情', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: '导入 CSV', exact: true }).click()
  await fileRow(page, file.name).getByRole('button', { name: '选择 CSV 文件', exact: true }).click()
  const preview = await responseFor(page, 'POST', `${org}/jobs/import-preview`, () =>
    button(page, '预检导入').click(),
  )
  requireStatus(preview, 200)
  await page.getByRole('heading', { name: '导入内容', exact: true }).waitFor()
  const imported = await businessWrite(page, 'POST', `${org}/jobs`, 202, () =>
    page.getByRole('dialog').getByRole('button', { name: '确认变更', exact: true }).click(),
  )
  await successNotice(page, imported, false)
  await page.keyboard.press('Escape')
  await openBusiness(page, 'organization', 'files', '文件管理')
  return file
}

async function rejectLinkedDelete(page: Page, files: string, file: FileRecord) {
  const etag = await details(page, files, file)
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: '删除文件', exact: true }).click()
  const response = await responseFor(page, 'DELETE', `${files}/${file.id}`, () =>
    dialog.getByRole('button', { name: '确认删除', exact: true }).click(),
  )
  requireStatus(response, 409)
  checkDeleteRequest(response, etag)
  const error = await readJson<{ code: string }>(response)
  if (error.code !== 'file_in_use') {
    throw new Error('关联文件未返回预期错误')
  }
  await dialog.getByText('文件被字典导入任务引用，无法删除。', { exact: true }).waitFor()
  await page.keyboard.press('Escape')
  await fileRow(page, file.name).waitFor()
  const downloadResponse = await responseFor(
    page,
    'GET',
    `${files}/${file.id}/content`,
    async () => {
      await details(page, files, file)
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        dialog.getByRole('button', { name: '下载', exact: true }).click(),
      ])
      const path = await download.path()
      if (!path || !(await readFile(path, 'utf8')).includes('合成导入选项')) {
        throw new Error('关联文件下载内容不一致')
      }
    },
  )
  requireStatus(downloadResponse, 200)
  return etag
}

async function deniedDelete(page: Page, files: string, file: FileRecord, etag: string) {
  await page.goto('/organization/files')
  await page.getByText('当前账号无权访问此页面。请联系组织管理员。', { exact: true }).waitFor()
  const origin = new URL(page.url()).origin
  const session = await page.request.get('/api/v1/session', { headers: { Origin: origin } })
  requireStatus(session, 200)
  const { csrf_token: csrf } = await readJson<{ csrf_token: string }>(session)
  if (!csrf) {
    throw new Error('普通成员会话缺少防伪令牌')
  }
  const response = await page.request.delete(`/api/v1${files}/${file.id}`, {
    headers: {
      Origin: origin,
      'X-CSRF-Token': csrf,
      'If-Match': etag,
      'Idempotency-Key': uniqueCode(),
    },
  })
  requireStatus(response, 403)
}

test('real organization file deletion', async ({ browser, baseURL }) => {
  test.setTimeout(800_000)
  let linked: FileRecord | undefined
  let files: string | undefined
  let linkedEtag: string | undefined
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'admin')
    await selectBusinessOrganization(page, organization)
    files = await openBusiness(page, 'organization', 'files', '文件管理')
    const disposable = await upload(page, files, `${uniqueCode()}.csv`, 'synthetic,delete\n')
    await businessStep(page, '取消并确认删除未关联文件', () =>
      cancelAndDelete(page, files!, disposable),
    )
    linked = await businessStep(page, '创建关联导入任务的文件', () =>
      createLinkedFile(page, files!),
    )
    linkedEtag = await businessStep(page, '拒绝删除关联文件并核对下载', () =>
      rejectLinkedDelete(page, files!, linked!),
    )
  })
  if (!files || !linked || !linkedEtag) {
    throw new Error('缺少关联文件测试状态')
  }
  const target = { files, linked, etag: linkedEtag }
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'member')
    await selectBusinessOrganization(page, organization)
    await businessStep(page, '普通成员无权删除文件', () =>
      deniedDelete(page, target.files, target.linked, target.etag),
    )
  })
})
