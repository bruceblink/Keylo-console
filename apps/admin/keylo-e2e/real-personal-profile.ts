import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test, type Page, type TestInfo } from '@playwright/test'

import { readJson } from './organization-response'
import {
  businessLogin,
  businessStep,
  businessWrite,
  selectBusinessOrganization,
  withBusinessPage,
} from './real-business-browser'
import { requireStatus, required, signOut } from './real-org-browser'

type Profile = {
  user_id: string
  username: string
  display_name: string | null
  email_verified: boolean
  totp_enabled: boolean
  passkey_enabled: boolean
  created_at: string
}
type Session = { user: { id: string; name: string; display_name?: string } }

async function profile(page: Page) {
  const response = await page.request.get('/api/v1/account/profile')
  requireStatus(response, 200)
  return readJson<Profile>(response)
}

async function account(page: Page) {
  await page.goto('/setup/account')
  await expect(page.getByRole('heading', { name: '个人资料', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: '账号安全', exact: true })).toBeVisible()
}

async function screenshot(page: Page, info: TestInfo, width: number) {
  await page.setViewportSize({ width, height: width === 320 ? 800 : 900 })
  await expect(page.getByRole('heading', { name: '个人资料', exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await mkdir(info.project.outputDir, { recursive: true })
  const path = join(info.project.outputDir, `personal-profile-${width}.png`)
  await page.screenshot({ path, animations: 'disabled' })
  await info.attach(`personal-profile-${width}`, { path, contentType: 'image/png' })
}

async function update(page: Page, name: string) {
  await page.getByRole('button', { name: '编辑显示名称', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '编辑显示名称' })
  await dialog.getByLabel('显示名称', { exact: true }).fill(name)
  return businessWrite(page, 'PUT', '/account/profile', 200, () =>
    dialog.getByRole('button', { name: '保存显示名称' }).click(),
  )
}

async function reset(page: Page) {
  await page.getByRole('button', { name: '恢复默认', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '恢复默认显示名称' })
  return businessWrite(page, 'PUT', '/account/profile', 200, () =>
    dialog.getByRole('button', { name: '确认恢复' }).click(),
  )
}

test('real personal profile updates and restores the current account', async ({
  browser,
  baseURL,
}, info) => {
  test.setTimeout(300_000)
  await withBusinessPage(browser, baseURL, async (admin) => {
    await businessLogin(admin, 'admin')
    await selectBusinessOrganization(admin, required('KEYLO_E2E_ORGANIZATION'))
    await businessStep(admin, '读取个人资料', () => account(admin))
    const before = await profile(admin)
    expect(before.display_name).toBeNull()
    const name = `测试显示 ${randomUUID()}`
    const changed = await businessStep(admin, '修改显示名称', () => update(admin, name))
    await businessStep(admin, '核对操作回执', async () => {
      const operation = changed.request().headers()['idempotency-key']
      if (!operation) {
        throw new Error('缺少操作 ID')
      }
      requireStatus(await admin.request.get(`/api/v1/operations/${operation}`), 200)
    })
    await businessStep(admin, '核对会话显示', async () => {
      await expect(admin.getByText(name, { exact: true }).first()).toBeVisible()
      const session = await admin.request.get('/api/v1/session')
      requireStatus(session, 200)
      expect((await readJson<Session>(session)).user).toMatchObject({
        id: before.user_id,
        name: before.username,
        display_name: name,
      })
      await admin.reload()
      expect((await profile(admin)).display_name).toBe(name)
    })
    await businessStep(admin, '核对个人账户布局', async () => {
      await screenshot(admin, info, 1647)
      await screenshot(admin, info, 320)
      await admin.setViewportSize({ width: 1647, height: 900 })
    })
    await businessStep(admin, '切换组织', async () => {
      await selectBusinessOrganization(admin, 'Keylo E2E Member Organization')
      expect((await profile(admin)).display_name).toBe(name)
    })
    await withBusinessPage(browser, baseURL, async (member) => {
      await businessLogin(member, 'member')
      await businessStep(member, '核对其他账号', async () => {
        const other = await profile(member)
        expect(other.user_id).not.toBe(before.user_id)
        expect(other.display_name).toBeNull()
        const operation = changed.request().headers()['idempotency-key']
        if (!operation) {
          throw new Error('缺少操作 ID')
        }
        requireStatus(await member.request.get(`/api/v1/operations/${operation}`), 404)
        requireStatus(
          await member.request.get(`/api/v1/account/profile?user_id=${before.user_id}`),
          400,
        )
      })
    })
    await businessStep(admin, '重新登录', async () => {
      await signOut(admin)
      requireStatus(await admin.request.get('/api/v1/account/profile'), 401)
      await businessLogin(admin, 'admin')
      await account(admin)
      expect((await profile(admin)).display_name).toBe(name)
    })
    await businessStep(admin, '恢复默认', async () => {
      await reset(admin)
      expect((await profile(admin)).display_name).toBeNull()
      await expect(admin.getByText('使用登录用户名', { exact: true })).toBeVisible()
    })
  })
})
