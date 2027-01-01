import { expect, test as base, type Request } from '@playwright/test'

import { failure, type Reply } from './contract-server'
import { OrgContractServer, orgPath } from './org-contract-server'
import { orgLogin } from './org-contract-ui'

const approvals = `${orgPath}/approvals`
const announcement = `${orgPath}/announcements`
const announcementId = '00000000-0000-4000-8000-000000000001'
const approvalId = '00000000-0000-4000-8000-000000000002'
const archiveId = `${approvals}/${approvalId}`
const target = `${announcement}/${announcementId}`
const workflow = `${orgPath}/approval-workflows/announcement-archival`
const review = 'organization.approvals.review'
const read = 'organization.announcements.read'
const publish = 'organization.announcements.publish'
const manage = 'organization.approvals.manage'
const requester = 'user-one'
const reviewer = 'user-reviewer'
const reviewerMember = { reviewer_member_id: 'reviewer-member' }
const tag = (digit: string) => `"${digit.repeat(64)}"`
const pageData = <T>(items: T[]) => ({
  items,
  pagination: { page: 1, page_size: 20, total: items.length, total_pages: items.length ? 1 : 0 },
})

class ArchiveApprovalContract extends OrgContractServer {
  actor = requester
  archiveRevision = 0
  archived = false
  phase: 'none' | 'pending' | 'approved' | 'executed' = 'none'
  requestBody: unknown
  checkedWrites = 0
  item = {
    id: announcementId,
    scope: 'organization',
    title: '需归档的公告',
    body: '合成公告内容',
    audience: 'all',
    status: 'withdrawn',
    starts_at: null,
    ends_at: '2026-12-01T00:00:00Z',
    published_at: '2026-11-30T00:00:00Z',
    updated_at: '2026-12-27T12:00:00Z',
  }

  constructor() {
    super()
    this.modules = ['organization-management', 'resources']
    this.permissions = [read, publish, manage, review]
    this.override('GET', `${orgPath}/approval-workflows/announcement-publication`, () =>
      this.permissions.includes(manage) ? this.versioned({ revision: 0 }, 'a') : this.denied(),
    )
    this.override('GET', workflow, () =>
      this.permissions.includes(manage) ? this.workflowReply() : this.denied(),
    )
    this.override('PUT', `${workflow}/draft`, (request) => {
      const rejection = this.checkWrite(request, manage, String(this.archiveRevision))
      if (rejection) {
        return rejection
      }
      expect(request.postDataJSON()).toEqual(reviewerMember)
      this.archiveRevision = 1
      return this.workflowReply()
    })
    this.override('POST', `${workflow}/publication`, (request) => {
      const rejection = this.checkWrite(request, manage, '1')
      if (rejection) {
        return rejection
      }
      expect(request.postDataJSON()).toEqual({})
      this.archiveRevision = 2
      return this.workflowReply()
    })
    this.override('GET', announcement, () => ({ status: 200, json: pageData([this.item]) }))
    this.override('GET', target, () => this.versioned(this.item, this.archived ? '5' : 'c'))
    this.override('PUT', `${target}/status`, (request) => {
      const rejection = this.checkWrite(request, publish, 'c')
      if (rejection) {
        return rejection
      }
      expect(request.postDataJSON()).toEqual({ status: 'archived' })
      return failure(409, 'approval_required')
    })
    this.override('POST', approvals, (request) => {
      const rejection = this.checkWrite(request, publish, 'c')
      if (rejection) {
        return rejection
      }
      expect(this.archiveRevision).toBe(2)
      this.requestBody = request.postDataJSON()
      this.phase = 'pending'
      return this.versioned(this.approval(), 'b', 201)
    })
    this.override('GET', approvals, (request) => {
      const assigned = new URL(request.url()).searchParams.get('view') === 'assigned'
      if (assigned && !this.permissions.includes(review)) {
        return this.denied()
      }
      const visible = assigned
        ? this.actor === reviewer && this.phase === 'pending'
        : this.actor === requester && this.phase !== 'none'
      return { status: 200, json: pageData(visible ? [this.approval()] : []) }
    })
    this.override('GET', archiveId, () => {
      if (
        this.actor !== requester &&
        (this.actor !== reviewer || !this.permissions.includes(review))
      ) {
        return failure(404, 'not_found')
      }
      return this.versioned(
        { ...this.approval(), announcement: { ...this.item, status: 'withdrawn' } },
        this.phaseTag(),
      )
    })
    this.override('POST', `${archiveId}/decision`, (request) => {
      const rejection = this.checkWrite(request, review, 'b')
      if (rejection) {
        return rejection
      }
      if (this.actor !== reviewer || this.phase !== 'pending') {
        return failure(404, 'not_found')
      }
      expect(request.postDataJSON()).toEqual({ decision: 'approve' })
      this.phase = 'approved'
      return this.versioned(this.approval(), 'd')
    })
    this.override('POST', `${archiveId}/execution`, (request) => {
      const rejection = this.checkWrite(request, publish, 'd')
      if (rejection) {
        return rejection
      }
      if (this.actor !== requester || this.phase !== 'approved') {
        return failure(404, 'not_found')
      }
      expect(request.postDataJSON()).toEqual({})
      this.phase = 'executed'
      this.archived = true
      this.item.status = 'archived'
      return this.versioned(this.approval(), 'e')
    })
  }

  override session() {
    const session = super.session()
    return { ...session, user: { ...session.user, id: this.actor } }
  }

  private denied() {
    return failure(403, 'permission_denied')
  }

  private checkWrite(request: Request, permission: string, digit: string) {
    if (!this.permissions.includes(permission)) {
      return this.denied()
    }
    if (request.headers()['if-match'] !== tag(digit)) {
      return failure(412, 'version_conflict')
    }
    expect(request.headers()['idempotency-key']).toBeTruthy()
    this.checkedWrites++
    return undefined
  }

  private versioned(json: Reply['json'], digit: string, status = 200): Reply {
    return { status, json, headers: { ETag: tag(digit) } }
  }

  private workflowReply() {
    return this.versioned(
      {
        revision: this.archiveRevision,
        ...(this.archiveRevision > 0 ? { draft: reviewerMember } : {}),
        ...(this.archiveRevision === 2 ? { active: { version: 1, ...reviewerMember } } : {}),
      },
      String(this.archiveRevision),
    )
  }

  private phaseTag() {
    return this.phase === 'executed' ? 'e' : this.phase === 'approved' ? 'd' : 'b'
  }

  private approval() {
    return {
      id: approvalId,
      kind: 'announcement_archive',
      announcement_id: announcementId,
      workflow_version: 1,
      requester_id: requester,
      ...reviewerMember,
      status: this.phase === 'pending' ? 'pending' : 'approved',
      execution_status: this.phase === 'executed' ? 'succeeded' : 'not_started',
      revision: this.phase === 'executed' ? 3 : this.phase === 'approved' ? 2 : 1,
      created_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 86_400_000).toISOString(),
    }
  }
}

const test = base.extend<{ api: ArchiveApprovalContract }>({
  api: async ({ page, baseURL }, use) => {
    const api = new ArchiveApprovalContract()
    await api.attach(page, baseURL)
    await use(api)
    expect(api.unexpected).toEqual([])
  },
})

test('announcement archival approval configures a separate workflow and executes after review', async ({
  page,
  api,
}) => {
  test.setTimeout(90_000)
  await orgLogin(page)
  await page.goto('/organization/approvals/workflow')
  const kind = page.getByRole('combobox', { name: '审批类型' })
  await expect(kind).toHaveValue('announcement-publication')
  await kind.selectOption('announcement-archival')
  await page
    .getByRole('textbox', { name: '输入审批人成员标识' })
    .fill(reviewerMember.reviewer_member_id)
  await page.getByRole('button', { name: '保存草稿', exact: true }).click()
  await page.getByRole('button', { name: '发布流程', exact: true }).click()
  await page.getByRole('button', { name: '确认操作', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: '已启用' })).toBeVisible()
  await kind.selectOption('announcement-publication')
  await expect(page.getByRole('status').filter({ hasText: '未启用' })).toBeVisible()

  await page.goto('/announcement-management')
  await page
    .getByRole('row')
    .filter({ hasText: api.item.title })
    .getByRole('button', { name: '查看详情' })
    .click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: '归档', exact: true }).click()
  await dialog.getByRole('button', { name: '确认变更' }).click()
  await dialog.getByRole('button', { name: '提交审批' }).click()
  await expect.poll(() => api.phase).toBe('pending')
  expect(api.requestBody).toEqual({ kind: 'announcement_archive', announcement_id: announcementId })
  expect(api.archived).toBe(false)

  api.actor = reviewer
  api.permissions = [read, review]
  await page.goto('/organization/approvals')
  await page.getByRole('button', { name: '待我审批' }).click()
  await page
    .getByRole('row')
    .filter({ hasText: '公告归档' })
    .getByRole('button', { name: '查看详情' })
    .click()
  await expect(dialog.getByRole('button', { name: '执行归档' })).toHaveCount(0)
  await dialog.getByRole('button', { name: '批准', exact: true }).click()
  await dialog.getByRole('button', { name: '确认操作', exact: true }).click()
  await expect.poll(() => api.phase).toBe('approved')
  expect(api.archived).toBe(false)

  api.actor = requester
  api.permissions = [read, publish]
  await page.goto('/organization/approvals')
  await page
    .getByRole('row')
    .filter({ hasText: '公告归档' })
    .getByRole('button', { name: '查看详情' })
    .click()
  await expect(dialog.getByRole('button', { name: '批准', exact: true })).toHaveCount(0)
  await dialog.getByRole('button', { name: '执行归档' }).click()
  await dialog.getByRole('button', { name: '确认操作', exact: true }).click()
  await expect.poll(() => api.phase).toBe('executed')
  expect(api.checkedWrites).toBe(6)
  await page.goto('/announcement-management')
  await expect(page.getByRole('row').filter({ hasText: api.item.title })).toContainText('已归档')
})

test('announcement archival approval hides workflow and mutation controls from a reader', async ({
  page,
  api,
}) => {
  api.permissions = [read]
  await orgLogin(page)
  await page.goto('/organization/approvals/workflow')
  await expect(page.getByText('当前账号无权访问此页面。', { exact: false })).toBeVisible()
  expect(api.calls.some((call) => call.includes('/approval-workflows/'))).toBe(false)
  await page.goto('/announcement-management')
  await page
    .getByRole('row')
    .filter({ hasText: api.item.title })
    .getByRole('button', { name: '查看详情' })
    .click()
  await expect(page.getByRole('dialog').getByText(api.item.body)).toBeVisible()
  await expect(
    page.getByRole('dialog').getByRole('button', { name: '归档', exact: true }),
  ).toHaveCount(0)
  expect(api.checkedWrites).toBe(0)
})

test('empty approval page opens announcement drafts and workflow settings when permitted', async ({
  page,
  api,
}) => {
  api.permissions = [read, 'organization.announcements.write', manage]
  api.item.status = 'draft'
  await orgLogin(page)
  await page.goto('/organization/approvals')
  await expect(page.getByText('暂无记录')).toBeVisible()
  await expect(page.getByRole('button', { name: '待我审批' })).toHaveCount(0)
  const content = page.locator('#content')
  await content.getByRole('link', { name: '公告管理' }).click()
  await expect(page).toHaveURL(/\/announcement-management$/)
  await page
    .getByRole('row')
    .filter({ hasText: api.item.title })
    .getByRole('button', { name: '编辑' })
    .click()
  await expect(page.getByRole('dialog').getByRole('textbox', { name: '标题' })).toHaveValue(
    api.item.title,
  )
  await page.keyboard.press('Escape')
  await page.goto('/organization/approvals')
  await content.getByRole('link', { name: '公告审批流程' }).click()
  await expect(page).toHaveURL(/\/organization\/approvals\/workflow$/)
  await expect(page.getByRole('combobox', { name: '审批类型' })).toBeVisible()
  expect(api.checkedWrites).toBe(0)
})

test('announcement archival approval stops execution when publish permission is revoked', async ({
  page,
  api,
}) => {
  api.phase = 'approved'
  api.permissions = [read, publish]
  await orgLogin(page)
  await page.goto('/organization/approvals')
  await page
    .getByRole('row')
    .filter({ hasText: '公告归档' })
    .getByRole('button', { name: '查看详情' })
    .click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: '执行归档' }).click()
  api.permissions = [read]
  const [denied] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === `/api/v1${archiveId}/execution`,
    ),
    dialog.getByRole('button', { name: '确认操作', exact: true }).click(),
  ])
  expect(denied.status()).toBe(403)
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('button', { name: '刷新会话' })).toBeVisible()
  expect(api.phase).toBe('approved')
  expect(api.archived).toBe(false)
})
