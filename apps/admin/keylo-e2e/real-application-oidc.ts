import { randomUUID } from 'node:crypto'

import { test } from '@playwright/test'

import { readJson } from './organization-response'
import {
  callback,
  runRelyingPartyFlow,
  startRelyingParty,
  stopRelyingParty,
  verifyOldSecretRejected,
} from './real-application-oidc-browser'
import {
  businessLogin,
  businessWrite,
  selectBusinessOrganization,
  withBusinessPage,
} from './real-business-browser'
import { required, requireStatus } from './real-org-browser'

test('real application OIDC integration', async ({ browser, baseURL }, info) => {
  test.skip(
    !process.env.KEYLO_E2E_SPRING_JAR &&
      !info.config.argv.includes('real application OIDC integration'),
    '需要显式配置 Spring 可执行包',
  )
  test.setTimeout(360_000)
  if (!baseURL) {
    throw new Error('缺少本机站点')
  }
  const issuer = baseURL.replace(/\/$/, '')
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'admin')
    await selectBusinessOrganization(page, required('KEYLO_E2E_ORGANIZATION'))
    const session = await page.request.get('/api/v1/session')
    const org = (await readJson<{ active_organization_id: string }>(session)).active_organization_id
    const path = `/organizations/${org}/applications`
    const clientId = `e2e-${randomUUID()}`
    await page.goto('/organization/applications')
    await page.getByRole('button', { name: '创建应用', exact: true }).click()
    const create = page.getByRole('dialog', { name: '创建应用' })
    await create.getByLabel('应用标识').fill(clientId)
    await create.getByLabel('应用名称').fill(clientId)
    const created = await businessWrite(page, 'POST', path, 201, () =>
      create.getByRole('button', { name: '创建应用' }).click(),
    )
    const app = await readJson<{ id: string }>(created)
    const drawer = page.getByRole('dialog', { name: '应用详情' })
    await drawer.getByRole('button', { name: 'OIDC 接入向导' }).click()
    const wizard = page.getByRole('dialog', { name: 'OIDC 接入向导' })
    await wizard.getByLabel('客户端 ID').fill(clientId)
    await wizard.getByLabel('回调地址').fill(callback)
    const oidc = `${path}/${app.id}/oidc-client`
    const registered = await businessWrite(page, 'POST', oidc, 201, () =>
      wizard.getByRole('button', { name: '创建客户端' }).click(),
    )
    const original = ((await registered.json()) as { client_secret?: string }).client_secret
    if (!original) {
      throw new Error('未收到首次密钥')
    }
    await wizard.getByRole('button', { name: '已安全保存' }).click()
    let child = await startRelyingParty(issuer, clientId, original)
    try {
      await runRelyingPartyFlow(browser, false)
      await runRelyingPartyFlow(browser, true)
      await wizard.getByRole('button', { name: '轮换密钥' }).click()
      const rotated = await businessWrite(page, 'POST', `${oidc}/rotate-secret`, 200, () =>
        wizard.getByRole('button', { name: '确认轮换' }).click(),
      )
      const next = ((await rotated.json()) as { client_secret?: string }).client_secret
      if (!next || next === original) {
        throw new Error('轮换未返回新密钥')
      }
      await wizard.getByRole('button', { name: '已安全保存' }).click()
      await verifyOldSecretRejected(issuer, clientId, original)
      await stopRelyingParty(child)
      child = await startRelyingParty(issuer, clientId, next)
      await runRelyingPartyFlow(browser, true)
      const read = await page.request.get(`/api/v1${oidc}`)
      const body = (await read.json()) as Record<string, unknown>
      if ('client_secret' in body) {
        throw new Error('读取接口返回了密钥')
      }
    } finally {
      await stopRelyingParty(child)
    }
  })
})

test('real public application OIDC integration', async ({ browser, baseURL }, info) => {
  test.skip(
    !process.env.KEYLO_E2E_SPRING_JAR &&
      !info.config.argv.includes('real public application OIDC integration'),
    '需要显式配置 Spring 可执行包',
  )
  test.setTimeout(360_000)
  if (!baseURL) {
    throw new Error('缺少本机站点')
  }
  const issuer = baseURL.replace(/\/$/, '')
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'admin')
    await selectBusinessOrganization(page, required('KEYLO_E2E_ORGANIZATION'))
    const session = await page.request.get('/api/v1/session')
    requireStatus(session, 200)
    const org = (await readJson<{ active_organization_id: string }>(session)).active_organization_id
    const path = `/organizations/${org}/applications`
    const clientId = `e2e-${randomUUID()}`
    await page.goto('/organization/applications')
    await page.getByRole('button', { name: '创建应用', exact: true }).click()
    const create = page.getByRole('dialog', { name: '创建应用' })
    await create.getByLabel('应用标识').fill(clientId)
    await create.getByLabel('应用名称').fill(clientId)
    const created = await businessWrite(page, 'POST', path, 201, () =>
      create.getByRole('button', { name: '创建应用' }).click(),
    )
    const app = await readJson<{ id: string }>(created)
    const drawer = page.getByRole('dialog', { name: '应用详情' })
    await drawer.getByRole('button', { name: 'OIDC 接入向导' }).click()
    const wizard = page.getByRole('dialog', { name: 'OIDC 接入向导' })
    await wizard.getByLabel('客户端 ID').fill(clientId)
    await wizard.getByLabel('客户端类型').selectOption('public')
    await wizard.getByLabel('回调地址').fill(callback)
    const oidc = `${path}/${app.id}/oidc-client`
    const registered = await businessWrite(page, 'POST', oidc, 201, () =>
      wizard.getByRole('button', { name: '创建客户端' }).click(),
    )
    const result = await readJson<{ client: { client_type: string }; client_secret?: unknown }>(
      registered,
    )
    if (
      result.client.client_type !== 'public' ||
      'client_secret' in result ||
      'client_secret' in result.client
    ) {
      throw new Error('公开客户端创建响应不符合要求')
    }
    await wizard.getByRole('button', { name: '保存配置' }).waitFor()
    const read = await page.request.get(`/api/v1${oidc}`)
    requireStatus(read, 200)
    const config = await readJson<{ client: { client_type: string }; client_secret?: unknown }>(
      read,
    )
    if (
      config.client.client_type !== 'public' ||
      'client_secret' in config ||
      'client_secret' in config.client
    ) {
      throw new Error('公开客户端读取响应不符合要求')
    }
    const child = await startRelyingParty(issuer, clientId)
    try {
      await runRelyingPartyFlow(browser, false, { issuer, id: clientId })
      await runRelyingPartyFlow(browser, true, { issuer, id: clientId })
    } finally {
      await stopRelyingParty(child)
    }
  })
})
