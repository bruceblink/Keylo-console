import { expect, test, type Page } from '@playwright/test'

import { readJson } from './organization-response'
import {
  businessLogin,
  businessStep,
  businessWrite,
  button,
  openBusiness,
  selectBusinessOrganization,
  uniqueCode,
  withBusinessPage,
} from './real-business-browser'
import { withScopedMember } from './real-business-p0-access'
import { required, requireStatus, responseFor } from './real-org-browser'

type Workflow = { active?: { version: number }; draft?: { reviewer_member_id: string } }
type Announcement = { id: string; status: string }
type Approval = {
  id: string
  kind: string
  announcement_id: string
  status: string
  execution_status: string
}

async function openArchiveWorkflow(page: Page, org: string) {
  const path = `/organizations/${org}/approval-workflows/announcement-archival`
  await page.goto('/organization/approval-workflow')
  const kind = page.getByRole('combobox', { name: '审批类型' })
  await expect(kind).toHaveValue('announcement-publication')
  const response = await responseFor(page, 'GET', path, () =>
    kind.selectOption('announcement-archival').then(() => undefined),
  )
  requireStatus(response, 200)
  return { path, data: await readJson<Workflow>(response) }
}

async function configureArchive(page: Page, org: string) {
  const { path, data } = await openArchiveWorkflow(page, org)
  if (data.active) {
    throw new Error('隔离测试组织已存在启用归档流程')
  }
  const selector = page.getByLabel('选择有审批权限的有效成员', { exact: true })
  const option = selector.locator('option').filter({ hasText: required('KEYLO_E2E_MFA_USERNAME') })
  await option.waitFor({ state: 'attached' })
  const reviewer = await option.getAttribute('value')
  if (!reviewer) {
    throw new Error('缺少测试审批人')
  }
  // 停用后的草稿仍保留。内容相同则不要点击不可用的保存按钮。
  if (data.draft?.reviewer_member_id !== reviewer) {
    await selector.selectOption(reviewer)
    await businessWrite(page, 'PUT', `${path}/draft`, 200, () => button(page, '保存草稿').click())
  }
  await button(page, '发布流程').click()
  await businessWrite(page, 'POST', `${path}/publication`, 200, () =>
    button(page, '确认操作').click(),
  )
  await expect(page.getByText(/已启用/)).toBeVisible()
  const [publication, archive] = await Promise.all([
    page.request.get(`/api/v1/organizations/${org}/approval-workflows/announcement-publication`),
    page.request.get('/api/v1' + path),
  ])
  requireStatus(publication, 200)
  requireStatus(archive, 200)
  expect((await readJson<Workflow>(publication)).active).toBeUndefined()
  expect((await readJson<Workflow>(archive)).active?.version).toBeGreaterThan(0)
}

async function disableArchive(page: Page, org: string) {
  const { path, data } = await openArchiveWorkflow(page, org)
  if (!data.active) {
    return
  }
  await button(page, '停用流程').click()
  await businessWrite(page, 'POST', `${path}/deactivation`, 200, () =>
    button(page, '确认操作').click(),
  )
  await expect(page.getByText('未启用', { exact: true })).toBeVisible()
}

async function createArchiveRequest(page: Page, org: string) {
  const path = await openBusiness(page, 'organization', 'announcements', '公告管理')
  const title = `合成归档审批 ${uniqueCode()}`
  await button(page, '创建').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('标题', { exact: true }).fill(title)
  await dialog.getByLabel('正文', { exact: true }).fill('真实浏览器归档审批合成正文')
  await dialog.getByRole('button', { name: '保存', exact: true }).click()
  const created = await businessWrite(page, 'POST', path, 201, () =>
    button(page, '确认变更').click(),
  )
  const announcement = await readJson<Announcement>(created)
  expect(announcement.status).toBe('draft')
  await page
    .getByRole('row')
    .filter({ hasText: title })
    .getByRole('button', { name: '查看详情' })
    .click()
  await dialog.getByRole('button', { name: '归档', exact: true }).click()
  const rejected = await responseFor(page, 'PUT', `${path}/${announcement.id}/status`, () =>
    button(page, '确认变更').click(),
  )
  requireStatus(rejected, 409)
  const response = await businessWrite(page, 'POST', `/organizations/${org}/approvals`, 201, () =>
    button(page, '提交审批').click(),
  )
  const approval = await readJson<Approval>(response)
  expect(approval).toMatchObject({
    kind: 'announcement_archive',
    announcement_id: announcement.id,
    status: 'pending',
  })
  return { announcementId: announcement.id, approvalId: approval.id, title }
}

async function openApproval(page: Page, id: string, assigned = false) {
  await page.goto('/organization/approvals')
  await page.getByRole('heading', { name: '审批', exact: true }).waitFor()
  if (assigned) {
    await button(page, '待我审批').click()
  }
  await page
    .getByRole('row')
    .filter({ hasText: id })
    .getByRole('button', { name: '查看详情' })
    .click()
  return page.getByRole('dialog')
}

async function verifyAnnouncement(page: Page, org: string, id: string, status: string) {
  const response = await page.request.get(`/api/v1/organizations/${org}/announcements/${id}`)
  requireStatus(response, 200)
  expect((await readJson<Announcement>(response)).status).toBe(status)
}

test('real P0 announcement archive approval and permission recovery', async ({
  browser,
  baseURL,
}) => {
  await withScopedMember(
    browser,
    baseURL,
    ['查看公告', '修改公告', '发布公告'],
    async (requester, org, access, admin) => {
      await businessStep(admin, '建立独立归档审批流程', () => configureArchive(admin, org))
      try {
        await access(true)
        const request = await businessStep(requester, '创建公告、直接归档拒绝并提交审批', () =>
          createArchiveRequest(requester, org),
        )
        const path = `/organizations/${org}/approvals/${request.approvalId}`
        await withBusinessPage(browser, baseURL, async (reviewer) => {
          await businessLogin(reviewer, 'mfa')
          await selectBusinessOrganization(reviewer, required('KEYLO_E2E_ORGANIZATION'))
          await businessStep(reviewer, '具名审批人完成真实 TOTP 批准', async () => {
            const dialog = await openApproval(reviewer, request.announcementId, true)
            await expect(dialog.getByText(request.title, { exact: true })).toBeVisible()
            await expect(dialog.getByRole('button', { name: '执行归档' })).toHaveCount(0)
            await dialog.getByRole('button', { name: '批准', exact: true }).click()
            const response = await businessWrite(
              reviewer,
              'POST',
              `${path}/decision`,
              200,
              () => button(reviewer, '确认操作').click(),
              true,
            )
            expect(await readJson<Approval>(response)).toMatchObject({
              status: 'approved',
              execution_status: 'not_started',
            })
          })
        })
        await businessStep(requester, '批准尚未归档，撤权拒绝执行', async () => {
          await verifyAnnouncement(admin, org, request.announcementId, 'draft')
          const dialog = await openApproval(requester, request.announcementId)
          await expect(dialog.getByRole('button', { name: '批准', exact: true })).toHaveCount(0)
          await dialog.getByRole('button', { name: '执行归档', exact: true }).click()
          await access(false)
          const denied = await responseFor(requester, 'POST', `${path}/execution`, () =>
            button(requester, '确认操作').click(),
          )
          requireStatus(denied, 403)
          await expect(dialog).toHaveCount(0)
          await verifyAnnouncement(admin, org, request.announcementId, 'draft')
        })
        await businessStep(requester, '恢复权限并归档，核对回执与审计', async () => {
          await access(true)
          const dialog = await openApproval(requester, request.announcementId)
          await dialog.getByRole('button', { name: '执行归档', exact: true }).click()
          const response = await businessWrite(requester, 'POST', `${path}/execution`, 200, () =>
            button(requester, '确认操作').click(),
          )
          expect(await readJson<Approval>(response)).toMatchObject({
            kind: 'announcement_archive',
            execution_status: 'succeeded',
          })
          const op = await response.request().headerValue('idempotency-key')
          if (!op) {
            throw new Error('执行请求缺少操作 ID')
          }
          requireStatus(
            await requester.request.get(`/api/v1/operations/${encodeURIComponent(op)}`),
            200,
          )
          const audit = await admin.request.get(
            `/api/v1/organizations/${org}/audit-events?operation_id=${encodeURIComponent(op)}&action=approval.execute&result=success`,
          )
          requireStatus(audit, 200)
          const events = await readJson<{ items: { action: string; result: string }[] }>(audit)
          expect(events.items).toHaveLength(1)
          expect(events.items[0]).toMatchObject({ action: 'approval.execute', result: 'success' })
          await verifyAnnouncement(admin, org, request.announcementId, 'archived')
          await requester.goto('/organization/announcements')
          await expect(requester.getByRole('row').filter({ hasText: request.title })).toContainText(
            '已归档',
          )
        })
      } finally {
        await disableArchive(admin, org)
      }
    },
  )
})
