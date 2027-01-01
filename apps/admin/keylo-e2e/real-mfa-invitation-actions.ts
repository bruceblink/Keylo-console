import { type Page } from '@playwright/test'

import { readJson } from './organization-response'
import { enterInstallationCode } from './real-installation-mfa-flow'
import { membersPage } from './real-org-actions'
import { requireStatus, responseFor, sameWrite } from './real-org-browser'

export async function sendMfaInvitation(
  page: Page,
  email: string,
  organization: string,
  secret: string,
  previousStep: number,
) {
  const members = await membersPage(page)
  const path = new URL(members.url()).pathname
    .replace('/api/v1', '')
    .replace(/\/members$/, '/invitations')
  await page.getByRole('button', { name: '邀请成员', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '邀请成员' })
  await dialog.getByText(organization, { exact: true }).waitFor()
  await dialog.getByLabel('收件人邮箱').fill(email)
  const first = await responseFor(page, 'POST', path, () =>
    dialog.getByRole('button', { name: '发送邀请' }).click(),
  )
  let response = first
  if (first.status() === 428) {
    const error = await readJson<{ code: string }>(first)
    if (error.code !== 'step_up_required') {
      throw new Error('复验响应类型错误')
    }
    response = await responseFor(page, 'POST', path, async () => {
      const verification = page.getByRole('dialog', { name: '确认敏感操作', exact: true })
      await enterInstallationCode(verification, secret, previousStep)
      await verification.getByRole('button', { name: '完成验证', exact: true }).click()
    })
    if (!sameWrite(first.request(), response.request())) {
      throw new Error('复验请求与原请求不一致')
    }
  }
  requireStatus(response, 201)
  const result = await readJson<{ delivery_status: string }>(response)
  if (result.delivery_status !== 'sent') {
    throw new Error('邀请邮件未发送')
  }
  await page.getByText('邀请已发送', { exact: true }).waitFor()
}

// 同时核对查询参数、服务响应和页面展示，确认记录属于本次合成邀请。
export async function checkInvitationHistory(
  page: Page,
  email: string,
  status: 'sent' | 'accepted',
) {
  const button = page.getByRole('button', { name: '我发出的邀请', exact: true })
  await button.click()
  const drawer = page.getByRole('dialog', { name: '我发出的邀请' })
  await drawer.waitFor()
  await drawer.getByLabel('搜索收件人邮箱').fill(email)
  await drawer.getByLabel('邀请状态').selectOption(status)
  const [response] = await Promise.all([
    page.waitForResponse((reply) => {
      const url = new URL(reply.url())
      return (
        reply.request().method() === 'GET' &&
        /^\/api\/v1\/organizations\/[^/]+\/invitations$/.test(url.pathname) &&
        url.searchParams.get('q') === email &&
        url.searchParams.get('status') === status
      )
    }),
    drawer.getByRole('button', { name: '查询', exact: true }).click(),
  ])
  requireStatus(response, 200)
  const data = await readJson<{ items: { recipient: string; status: string }[] }>(response)
  if (
    data.items.length !== 1 ||
    data.items[0].recipient !== email ||
    data.items[0].status !== status
  ) {
    throw new Error('邀请查询结果不符合预期')
  }
  const item = drawer.getByRole('listitem').filter({ hasText: email })
  await item.getByText(status === 'sent' ? '已发送' : '已接受', { exact: true }).waitFor()
  await drawer.getByRole('button', { name: '返回成员列表' }).click()
  await drawer.waitFor({ state: 'hidden' })
}
