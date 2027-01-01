import { expect, type Page } from '@playwright/test'

import { failure } from './contract-server'
import { test } from './org-contract-cases'
import { etag, type OrgContractServer } from './org-contract-server'
import { orgLogin } from './org-contract-ui'

const path = '/platform/workload-identities'
const certificate = '-----BEGIN CERTIFICATE-----\nMAMCAQA=\n-----END CERTIFICATE-----'
const candidatePath = '/platform/workload-identity-candidates'
const candidate = { principal_id: 'device-1', principal_type: 'device', display_name: '设备一' }
const binding = {
  id: 'binding-1',
  principal_id: candidate.principal_id,
  principal_type: candidate.principal_type,
  trust_domain: 'example.test',
  workload_path: '/workload/device',
  status: 'active',
  not_before: '2026-01-01T00:00:00Z',
  not_after: '2027-01-01T00:00:00Z',
}

function install(api: OrgContractServer) {
  api.modules = ['organization-management', 'resources']
  api.platformPermissions = [
    'platform.workload_identities.read',
    'platform.workload_identities.write',
    'platform.private_ca.trust_domains.read',
  ]
  let created = false
  let error: { status: number; code: string } | undefined
  api.override('GET', path, (request) => {
    const query = new URL(request.url()).searchParams
    const q = query.get('q')?.toLowerCase()
    const status = query.get('status')
    const items =
      created &&
      (!status || status === binding.status) &&
      (!q ||
        [binding.id, binding.principal_id, binding.trust_domain, binding.workload_path].some(
          (value) => value.includes(q),
        ))
        ? [binding]
        : []
    return {
      status: 200,
      json: {
        items,
        pagination: { page: 1, page_size: 20, total: items.length, total_pages: items.length },
      },
    }
  })
  api.override('GET', candidatePath, (request) => {
    const query = new URL(request.url()).searchParams
    const q = query.get('q')
    const page = Number(query.get('page'))
    const items = !q && page === 1 ? [candidate] : q === '设备' && page === 1 ? [candidate] : []
    return {
      status: 200,
      json: {
        items,
        pagination: {
          page,
          page_size: 10,
          total: q ? items.length : 11,
          total_pages: q ? items.length : 2,
        },
      },
    }
  })
  api.override('GET', path + '/' + binding.id, () => ({
    status: 200,
    headers: { ETag: etag },
    json: binding,
  }))
  api.override('POST', path, (request) => {
    const headers = request.headers()
    const body = request.postDataJSON() as {
      certificate_pem: string
      principal: { type: string; principal_id?: string; display_name?: string }
    }
    api.writes.push({
      path: '/api/v1' + path,
      key: headers['idempotency-key'],
      match: headers['if-match'],
      proof: headers['x-step-up-proof'],
      body,
    })
    if (
      !headers['idempotency-key'] ||
      headers['if-match'] ||
      body.certificate_pem !== certificate ||
      (body.principal.type === 'existing'
        ? body.principal.principal_id !== candidate.principal_id
        : body.principal.type !== 'new_device' || !body.principal.display_name)
    ) {
      return failure(400, 'validation_failed')
    }
    if (api.stepUp && !headers['x-step-up-proof']) {
      return failure(428, 'step_up_required', { verification_id: 'verify-org' })
    }
    if (error) {
      return failure(error.status, error.code)
    }
    if (api.stepUp && headers['x-step-up-proof'] !== 'org-proof') {
      return failure(403, 'permission_denied')
    }
    created = true
    return { status: 201, headers: { ETag: etag }, json: binding }
  })
  return {
    fail: (value: typeof error) => {
      error = value
    },
  }
}

async function searchBinding(page: Page, q: string) {
  const search = page.getByRole('searchbox', { name: '搜索绑定 ID、主体、信任域或路径' })
  await search.fill(q)
  const response = page.waitForResponse((item) => {
    const url = new URL(item.url())
    return url.pathname === '/api/v1' + path && url.searchParams.get('q') === q
  })
  await page.getByRole('button', { name: '查询', exact: true }).click()
  expect((await response).status()).toBe(200)
  await expect(page.getByRole('button', { name: '查看工作负载身份详情 binding-1' })).toBeVisible()
}

test('platform workload creation searches and pages candidates, verifies TOTP and opens details', async ({
  page,
  orgApi,
}) => {
  install(orgApi)
  orgApi.stepUp = true
  await orgLogin(page)
  await page.goto('/platform/certificates/workload-identities')
  await page.setViewportSize({ width: 320, height: 800 })
  await page.getByRole('button', { name: '创建工作负载身份' }).press('Enter')
  const dialog = page.getByRole('dialog', { name: '创建工作负载身份' })
  const pem = dialog.getByRole('textbox', { name: '公开叶证书（PEM）' })
  await pem.fill('-----BEGIN PRIVATE KEY-----\nMAMCAQA=\n-----END PRIVATE KEY-----')
  await expect(pem).toHaveValue('')
  await expect(dialog.getByRole('alert')).toBeVisible()
  await dialog.getByLabel('选择公开证书文件').setInputFiles({
    name: 'public.pem',
    mimeType: 'application/x-pem-file',
    buffer: Buffer.from(certificate),
  })
  await expect(pem).toHaveValue(certificate)
  await dialog.getByRole('button', { name: '下一页' }).press('Enter')
  await dialog.getByRole('searchbox', { name: '搜索主体 ID 或名称' }).fill('设备')
  await dialog.getByRole('searchbox', { name: '搜索主体 ID 或名称' }).press('Enter')
  await dialog.getByRole('radio', { name: /设备一/ }).check()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await dialog.getByRole('button', { name: '创建工作负载身份' }).click()
  await expect(dialog.getByText(/将提交一张公开叶证书/)).toBeVisible()
  await expect(dialog.getByText(certificate, { exact: true })).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(0)
  await dialog.getByRole('button', { name: '确认' }).click()
  const verification = page.getByRole('dialog', { name: '确认敏感操作' })
  await verification.getByLabel('验证码').fill('123456')
  await verification.getByRole('button', { name: '完成验证' }).click()
  const detail = page.getByRole('dialog', { name: '工作负载身份详情' })
  await expect(detail.getByText(binding.workload_path, { exact: true })).toBeVisible()
  await expect(detail.getByText(certificate, { exact: true })).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(2)
  expect(orgApi.writes[0]?.body).toEqual({
    certificate_pem: certificate,
    principal: { type: 'existing', principal_id: candidate.principal_id },
  })
  expect(orgApi.writes[1]).toEqual({ ...orgApi.writes[0], proof: 'org-proof' })
  expect(
    await page.evaluate(() =>
      [localStorage, sessionStorage].some((storage) =>
        Object.keys(storage).some((key) => storage.getItem(key)?.includes('BEGIN CERTIFICATE')),
      ),
    ),
  ).toBe(false)
  await detail.getByRole('button', { name: '关闭' }).click()
  await searchBinding(page, binding.id)
  await searchBinding(page, binding.trust_domain)
  await searchBinding(page, binding.workload_path)
  await searchBinding(page, binding.principal_id)
})

test('platform workload new device recovers unknown creation by receipt only', async ({
  page,
  orgApi,
}) => {
  const state = install(orgApi)
  state.fail({ status: 503, code: 'unavailable' })
  orgApi.receiptStatus = 'unavailable'
  await orgLogin(page)
  await page.goto('/platform/certificates/workload-identities')
  await page.getByRole('button', { name: '创建工作负载身份' }).click()
  const dialog = page.getByRole('dialog', { name: '创建工作负载身份' })
  await dialog.getByRole('textbox', { name: '公开叶证书（PEM）' }).fill(certificate)
  await dialog.getByRole('radio', { name: '新建设备主体' }).check()
  await dialog.getByRole('textbox', { name: '设备显示名称' }).fill('设备二')
  await dialog.getByRole('button', { name: '创建工作负载身份' }).click()
  await dialog.getByRole('button', { name: '确认' }).click()
  const query = dialog.getByRole('button', { name: '查询结果' })
  await expect(query).toBeEnabled()
  expect(orgApi.writes).toHaveLength(1)
  expect(orgApi.writes[0]?.body).toEqual({
    certificate_pem: certificate,
    principal: { type: 'new_device', display_name: '设备二' },
  })
  orgApi.receiptStatus = 'completed'
  await query.click()
  await expect
    .poll(
      () => orgApi.reads.filter((read) => read === '/operations/' + orgApi.writes[0]?.key).length,
    )
    .toBeGreaterThan(0)
  expect(orgApi.writes).toHaveLength(1)
})

test('platform workload creation supports English dark mode and narrow screens', async ({
  page,
  orgApi,
}) => {
  install(orgApi)
  let unavailable = true
  orgApi.override('GET', candidatePath, () =>
    unavailable
      ? failure(503, 'unavailable')
      : {
          status: 200,
          json: {
            items: [],
            pagination: { page: 1, page_size: 10, total: 0, total_pages: 0 },
          },
        },
  )
  await orgLogin(page)
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto('/platform/certificates/workload-identities')
  await page.getByRole('button', { name: '切换到深色模式' }).click()
  await page.getByRole('button', { name: '切换语言' }).click()
  await page.getByRole('menuitem', { name: 'English' }).click()
  await page.getByRole('button', { name: 'Create workload identity' }).press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Create workload identity' })
  await expect(page.locator('html')).toHaveClass(/dark/)
  await expect(dialog.getByRole('textbox', { name: 'Public leaf certificate (PEM)' })).toBeVisible()
  const retry = dialog.getByRole('button', { name: 'Retry', exact: true })
  await expect(retry).toBeVisible()
  unavailable = false
  await retry.press('Enter')
  await expect(dialog.getByText('No active platform principals match.')).toBeVisible()
  const bounds = await dialog.boundingBox()
  expect(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 390).toBe(true)
  await page.setViewportSize({ width: 320, height: 800 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await dialog.getByRole('radio', { name: 'Create a device principal' }).press('Space')
  await dialog.getByRole('button', { name: 'Create workload identity' }).press('Enter')
  await expect(
    dialog.getByText(/Private keys and certificate chains are not accepted/),
  ).toBeVisible()
  expect(orgApi.writes).toHaveLength(0)
})
