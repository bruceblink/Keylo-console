import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test, type Page, type TestInfo } from '@playwright/test'

import { readJson } from './organization-response'
import {
  businessLogin,
  businessStep,
  businessWrite,
  button,
  openBusiness,
  selectBusinessOrganization,
  withBusinessPage,
} from './real-business-browser'
import { requireStatus } from './real-org-browser'

async function publish(page: Page, title: string) {
  const path = await openBusiness(page, 'organization', 'announcements', '公告管理')
  await button(page, '创建').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('标题', { exact: true }).fill(title)
  await dialog.getByLabel('正文', { exact: true }).fill('收件测试正文\n第二行 <b>纯文本</b>')
  await dialog.getByRole('button', { name: '保存', exact: true }).click()
  const created = await businessWrite(page, 'POST', path, 201, () =>
    button(page, '确认变更').click(),
  )
  const { id } = await readJson<{ id: string }>(created)
  await page
    .getByRole('row')
    .filter({ hasText: title })
    .getByRole('button', { name: '查看详情' })
    .click()
  await dialog.getByRole('button', { name: '发布', exact: true }).click()
  await businessWrite(page, 'PUT', `${path}/${id}/status`, 200, () =>
    button(page, '确认变更').click(),
  )
  return { path, id }
}

async function withdraw(page: Page, title: string, path: string, id: string) {
  await openBusiness(page, 'organization', 'announcements', '公告管理')
  await page
    .getByRole('row')
    .filter({ hasText: title })
    .getByRole('button', { name: '查看详情' })
    .click()
  await page.getByRole('dialog').getByRole('button', { name: '撤回', exact: true }).click()
  await businessWrite(page, 'PUT', `${path}/${id}/status`, 200, () =>
    button(page, '确认变更').click(),
  )
}

async function search(page: Page, title: string) {
  await page.getByRole('heading', { name: '消息中心', exact: true }).waitFor()
  const form = page.getByRole('form', { name: '搜索消息' })
  await form.getByLabel('搜索消息', { exact: true }).fill(title)
  await form.getByRole('button', { name: '搜索消息', exact: true }).click()
}

async function screenshot(page: Page, info: TestInfo, width: number) {
  await page.setViewportSize({ width, height: width === 320 ? 800 : 900 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await mkdir(info.project.outputDir, { recursive: true })
  const path = join(info.project.outputDir, `inbox-${width}.png`)
  await page.screenshot({ path, animations: 'disabled' })
  await info.attach(`inbox-${width}`, { path, contentType: 'image/png' })
}

test('real inbox receives, marks, stars and hides withdrawn announcements', async ({
  browser,
  baseURL,
}, info) => {
  test.setTimeout(300_000)
  const title = `收件测试 ${randomUUID()}`
  await withBusinessPage(browser, baseURL, async (admin) => {
    await businessLogin(admin, 'admin')
    await selectBusinessOrganization(admin, 'Keylo E2E Admin Organization')
    const publication = await businessStep(admin, '发布组织公告', () => publish(admin, title))
    const publicationState = { withdrawn: false }
    try {
      await withBusinessPage(browser, baseURL, async (member) => {
        await businessLogin(member, 'member')
        await selectBusinessOrganization(member, 'Keylo E2E Admin Organization')
        await businessStep(member, '读取本人收件', async () => {
          await member.goto('/inbox')
          await search(member, title)
          const open = member.getByRole('button', { name: `查看消息 ${title}`, exact: true })
          await open.click()
          const drawer = member.getByRole('dialog', { name: '消息详情' })
          await expect(
            drawer.getByText('收件测试正文\n第二行 <b>纯文本</b>', { exact: true }),
          ).toBeVisible()
          await expect(drawer.locator('b')).toHaveCount(0)
          await expect(drawer.getByRole('button', { name: '标为已读' })).toBeVisible()
          await businessWrite(member, 'PUT', await statePath(member, title), 200, () =>
            drawer.getByRole('button', { name: '标为已读' }).click(),
          )
          await expect(drawer.getByRole('button', { name: '标为未读' })).toBeVisible()
          await businessWrite(member, 'PUT', await statePath(member, title), 200, () =>
            drawer.getByRole('button', { name: '添加星标' }).click(),
          )
          await expect(drawer.getByRole('button', { name: '取消星标' })).toBeVisible()
          await member.keyboard.press('Escape')
          await member.reload()
          await search(member, title)
          await expect(open).toBeVisible()
          await open.click()
          await expect(drawer.getByRole('button', { name: '标为未读' })).toBeVisible()
          await expect(drawer.getByRole('button', { name: '取消星标' })).toBeVisible()
          await member.keyboard.press('Escape')
          await screenshot(member, info, 1647)
          await screenshot(member, info, 320)
        })
        await businessStep(admin, '切换组织检查消息范围', async () => {
          await selectBusinessOrganization(admin, 'Keylo E2E Member Organization')
          await admin.goto('/inbox')
          await search(admin, title)
          await expect(admin.getByText('没有符合条件的消息。', { exact: true })).toBeVisible()
          await selectBusinessOrganization(admin, 'Keylo E2E Admin Organization')
        })
        await businessStep(admin, '撤回公告', async () => {
          await withdraw(admin, title, publication.path, publication.id)
          publicationState.withdrawn = true
        })
        await businessStep(member, '检查撤回后的收件', async () => {
          await member.reload()
          await search(member, title)
          await expect(member.getByText('没有符合条件的消息。', { exact: true })).toBeVisible()
        })
      })
    } finally {
      if (!publicationState.withdrawn) {
        await selectBusinessOrganization(admin, 'Keylo E2E Admin Organization')
        await withdraw(admin, title, publication.path, publication.id)
      }
    }
  })
})

async function statePath(page: Page, title: string) {
  const response = await page.request.get(`/api/v1/inbox/messages?q=${encodeURIComponent(title)}`)
  requireStatus(response, 200)
  const data = await readJson<{ items: { id: string }[] }>(response)
  if (data.items.length !== 1) {
    throw new Error('收件记录数量不正确')
  }
  return `/inbox/messages/${data.items[0]!.id}/state`
}
