import { expect, type APIResponse, type Page, type Response } from '@playwright/test'

function attachmentFailure(message: string): never {
  // 只输出固定诊断，不记录请求路径、响应头值或凭据。
  process.stdout.write(`${message}\n`)
  throw new Error(message)
}

/** 核对附件响应头。重复的安全头即使被代理合并也会被拒绝。 */
export async function assertAttachmentHeaders(response: Response | APIResponse) {
  if (response.status() !== 200) {
    attachmentFailure('附件响应状态错误')
  }
  const headers = await response.headersArray()
  const values = (name: string) =>
    headers
      .filter((header) => header.name.toLowerCase() === name)
      .map((header) => header.value.trim())
  const nosniff = values('x-content-type-options')
  if (nosniff.length > 1 || nosniff.some((value) => value.includes(','))) {
    attachmentFailure('附件 nosniff 重复')
  }
  if (nosniff.length !== 1 || nosniff[0].toLowerCase() !== 'nosniff') {
    attachmentFailure('附件缺少 nosniff')
  }
  const cache = values('cache-control')
  const contentType = values('content-type')
  const disposition = values('content-disposition')
  if (cache.length !== 1 || cache[0].toLowerCase() !== 'no-store') {
    attachmentFailure('附件缓存策略错误')
  }
  if (contentType.length !== 1 || contentType[0].toLowerCase() !== 'application/octet-stream') {
    attachmentFailure('附件类型错误')
  }
  const match =
    disposition.length === 1 && /^attachment;\s*filename\*=UTF-8''([^;]+)$/i.exec(disposition[0])
  if (!match) {
    attachmentFailure('附件名称缺少 UTF-8 编码')
  }
  try {
    if (!decodeURIComponent(match[1])) {
      attachmentFailure('附件名称编码错误')
    }
  } catch {
    attachmentFailure('附件名称编码错误')
  }
}

/** 先检查真实 HTTP 响应，再读取浏览器保存的附件。 */
export async function downloadAttachment(
  page: Page,
  path: string,
  click: () => Promise<void>,
  kind: '文件' | '任务结果',
) {
  // 浏览器可能在响应头检查期间触发下载，提前监听并立即处理超时。
  const download = page.waitForEvent('download', { timeout: 30_000 }).catch(() => null)
  const response = page
    .waitForResponse(
      (reply) =>
        reply.request().method() === 'GET' && new URL(reply.url()).pathname === `/api/v1${path}`,
      { timeout: 30_000 },
    )
    .catch(() => null)
  await click()
  const reply = await response
  if (!reply) {
    attachmentFailure(`${kind}下载没有发出请求`)
  }
  await assertAttachmentHeaders(reply)
  const result = await download
  if (!result) {
    attachmentFailure(`${kind}响应成功但浏览器没有下载`)
  }
  return result
}

/** 核对当前写入对应的成功回执，避免误匹配其他操作或回执内部的加载状态。 */
export async function expectWrittenReceipt(page: Page, response: Response) {
  const id = response.request().headers()['idempotency-key']
  if (!id) {
    throw new Error('操作请求缺少 ID')
  }
  const operation = page.getByText(`操作 ID · ${id}`, { exact: true })
  const receipt = operation.locator('xpath=ancestor::section[1]')
  await expect(receipt.getByRole('status')).toHaveText('变更已完成。')
  await expect(receipt).toBeVisible()
}
