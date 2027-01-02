import { expect, type Locator, type Page } from '@playwright/test'

import { trendMetrics } from './dashboard-metrics-fixture'
import { test } from './org-contract-cases'
import { adminRole, orgPath } from './org-contract-server'
import { orgLogin } from './org-contract-ui'
import { installAccounts } from './platform-accounts-contract-cases'

async function textLeft(locator: Locator, relativeToCard = false) {
  return locator.evaluate((element, relative) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    let node = walker.nextNode()
    while (node && !node.textContent?.trim()) {
      node = walker.nextNode()
    }
    if (!node) {
      throw new Error('缺少可测量的文字')
    }
    const range = document.createRange()
    range.selectNodeContents(node)
    const rect = range.getBoundingClientRect()
    // 异步布局可能移动整张卡片。必须在同一次读取中扣除卡片自身的位移。
    const card = relative ? element.closest('[data-slot="card"]') : null
    if (relative && !card) {
      throw new Error('缺少趋势卡片')
    }
    const origin = card?.getBoundingClientRect().left ?? 0
    return rect.left - origin
  }, relativeToCard)
}

for (const width of [320, 360, 390, 430]) {
  for (const [path, name, columns, action] of [
    ['/organization/roles', '组织管理员', 4, /查看权限/],
    ['/organization/members', 'Example member', 3, /管理角色|查看角色/],
  ] as const) {
    test(`directory table ${path} at ${width}px`, async ({ page, orgApi }) => {
      orgApi.modules = ['organization-management', 'resources']
      if (path === '/organization/roles') {
        orgApi.override('GET', `${orgPath}/roles/${adminRole.id}`, () => ({
          status: 200,
          json: adminRole,
        }))
      }
      await page.setViewportSize({ width, height: 900 })
      await orgLogin(page)
      await page.goto(path)
      const table = page.getByRole('table').first()
      const row = table.getByRole('row').filter({ hasText: name }).first()
      await expect(row).toBeVisible()
      await expect(table.getByRole('columnheader')).toHaveCount(columns)
      await expect(row.getByRole('cell')).toHaveCount(columns)
      const geometry = await table.evaluate((element) => {
        const headers = [...element.querySelectorAll('thead th')]
        const cells = [...element.querySelector('tbody tr')!.querySelectorAll('td')]
        const midpoint = (item: Element) => {
          const rect = item.getBoundingClientRect()
          return rect.left + rect.width / 2
        }
        const region = element.parentElement!
        return {
          offsets: cells.map((cell, index) => Math.abs(midpoint(cell) - midpoint(headers[index]!))),
          displays: headers.map((header) => getComputedStyle(header).display),
          overflow: region.scrollWidth - region.clientWidth,
          pageOverflow:
            document.querySelector('main')!.scrollWidth -
            document.querySelector('main')!.clientWidth,
        }
      })
      expect(geometry.offsets.every((offset) => offset <= 2)).toBe(true)
      expect(geometry.displays.every((display) => display === 'table-cell')).toBe(true)
      expect(geometry.overflow).toBeLessThanOrEqual(1)
      expect(geometry.pageOverflow).toBe(0)
      const heading = page.getByRole('heading', {
        name: path.endsWith('roles') ? '角色与权限' : '组织成员',
        exact: true,
      })
      const frame = (await page.locator('[data-slot="list-panel"]').boundingBox())!
      const title = (await heading.locator('..').boundingBox())!
      const buttons = heading.locator('../..').getByRole('button')
      await expect(buttons.first()).toBeVisible()
      const edges = await buttons.evaluateAll((elements) => {
        const boxes = elements.map((element) => element.getBoundingClientRect())
        return {
          left: Math.min(...boxes.map((box) => box.left)),
          right: Math.max(...boxes.map((box) => box.right)),
          top: Math.min(...boxes.map((box) => box.top)),
        }
      })
      const edgeDifference =
        edges.top >= title.y + title.height
          ? Math.abs(edges.left - frame.x)
          : Math.abs(edges.right - frame.x - frame.width)
      expect(edgeDifference).toBeLessThanOrEqual(1)
      await row.getByRole('button', { name: action }).first().click()
      await expect(page.getByRole('dialog')).toBeVisible()
    })
  }
}
async function trendGeometry(page: Page, titleText: string, summary: RegExp, legend: string) {
  const title = page.getByRole('heading', { name: titleText, exact: true })
  const card = title.locator('..')
  await expect(card.getByText(summary)).toBeVisible()
  const titleLeft = await textLeft(title, true)
  const summaryLeft = await textLeft(card.getByText(summary), true)
  const legendLeft = await textLeft(card.getByText(legend, { exact: true }).first(), true)
  expect(summaryLeft - titleLeft).toBeGreaterThanOrEqual(8)
  expect(legendLeft - titleLeft).toBeGreaterThanOrEqual(8)
  expect(summaryLeft - titleLeft).toBeLessThanOrEqual(16)
  const sectionTitle = page.getByRole('heading', {
    name: /^(组织|平台)审计看板$|^(Organization|Platform) audit dashboard$/i,
  })
  const section = sectionTitle.locator('..').locator('..')
  const sectionBox = (await section.boundingBox())!
  const metricsBox = (await section.locator('dl').first().boundingBox())!
  const chartGroup = (await card.locator('..').boundingBox())!
  const scope = page.getByRole('group', { name: /看板范围|Dashboard scope/ })
  const scopeLeft = await textLeft(scope)
  const sectionTitleLeft = await textLeft(sectionTitle)
  const indent = metricsBox.x - sectionBox.x
  expect(sectionTitleLeft).toBeGreaterThanOrEqual(scopeLeft + 8)
  expect(sectionTitleLeft).toBeLessThanOrEqual(scopeLeft + 16)
  expect(metricsBox.x - sectionBox.x).toBeGreaterThanOrEqual(8)
  expect(metricsBox.x - sectionBox.x).toBeLessThanOrEqual(16)
  expect(chartGroup.x).toBeCloseTo(metricsBox.x, 0)
  expect(sectionBox.x + sectionBox.width - chartGroup.x - chartGroup.width).toBeCloseTo(indent, 0)
  const range = (await page
    .getByRole('group', { name: /统计周期|Reporting period/ })
    .boundingBox())!
  expect(range.x + range.width).toBeCloseTo(sectionBox.x + sectionBox.width, 0)
  expect(await page.locator('main').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
}

for (const width of [320, 1472]) {
  test(`content hierarchy dashboard at ${width}px`, async ({ page, orgApi }) => {
    await page.setViewportSize({ width, height: 900 })
    orgApi.modules = ['organization-management', 'resources']
    orgApi.platformPermissions = ['platform.audit.read']
    orgApi.override('GET', '/organizations/org-first/dashboard/metrics', trendMetrics)
    orgApi.override('GET', '/platform/dashboard/metrics', trendMetrics)
    await orgLogin(page)
    await page.goto('/dashboard')
    await trendGeometry(page, '管理操作趋势', /本期单个时间段最多记录/, '成功')
    await page.getByRole('button', { name: '平台', exact: true }).click()
    await trendGeometry(page, '管理操作趋势', /本期单个时间段最多记录/, '成功')
    await page.getByRole('button', { name: '切换到深色模式' }).click()
    await page.getByRole('button', { name: '切换语言' }).click()
    await page.getByRole('menuitem', { name: 'English' }).click()
    await trendGeometry(
      page,
      'Management operation trend',
      /The highest number of management operations/,
      'Successful',
    )
  })
}

test('content hierarchy route focus distinguishes pointer and keyboard navigation', async ({
  page,
  orgApi,
}) => {
  orgApi.modules = ['organization-management', 'resources']
  await orgLogin(page)
  await page.goto('/organization/members')
  const heading = page.getByRole('heading', { name: '组织成员', exact: true })
  await expect(heading).toBeVisible()
  expect(await heading.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('none')
  const roles = page
    .getByRole('navigation', { name: '管理导航' })
    .getByRole('link', { name: '角色与权限' })
  await roles.focus()
  await roles.press('Enter')
  const next = page.getByRole('heading', { name: '角色与权限', exact: true })
  await expect(next).toBeVisible()
  await expect(next).toHaveAttribute('data-keyboard-focus', '')
  expect(await next.evaluate((el) => getComputedStyle(el).outlineWidth)).toBe('1px')
})

for (const width of [320, 360, 390, 430, 1472]) {
  test(`content hierarchy approval workflow fields at ${width}px`, async ({ page, orgApi }) => {
    orgApi.modules = ['organization-management', 'resources']
    orgApi.permissions.push('organization.approvals.manage')
    orgApi.override(
      'GET',
      '/organizations/org-first/approval-workflows/announcement-publication',
      () => ({
        status: 200,
        headers: { ETag: `"${'a'.repeat(64)}"` },
        json: { revision: 0 },
      }),
    )
    await page.setViewportSize({ width, height: 900 })
    await orgLogin(page)
    await page.goto('/organization/approvals/workflow')
    const panel = page.locator('[data-slot="list-panel"]')
    const panelBox = (await panel.boundingBox())!
    await Promise.all(
      ['#approval-workflow-kind', '#approval-reviewer'].map(async (selector) => {
        const field = page.locator(selector)
        await expect(field).toBeVisible()
        const box = (await field.boundingBox())!
        const left = box.x - panelBox.x
        const right = panelBox.x + panelBox.width - box.x - box.width
        expect(left).toBeGreaterThanOrEqual(16)
        expect(right).toBeCloseTo(left, 0)
      }),
    )
    expect(await page.locator('main').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  })
}

for (const width of [320, 1472]) {
  for (const [path, title, body] of [
    ['/account/password-reset', '恢复账户', 'form'],
    ['/accept-invitation', '接受邀请', 'form'],
    ['/oidc/authorize', '授权应用', 'section'],
  ] as const) {
    test(`content hierarchy public ${path} at ${width}px`, async ({ page, orgApi }) => {
      orgApi.modules = ['organization-management', 'resources']
      await page.setViewportSize({ width, height: 900 })
      if (path === '/oidc/authorize') {
        await page.route('**/v1/oidc/authorize?**', (route) =>
          route.fulfill({
            json: {
              step: 'consent',
              client_name: 'Example client',
              scope: 'openid profile',
              console_csrf_token: 'test-csrf',
            },
          }),
        )
        const fields = new URLSearchParams({
          response_type: 'code',
          client_id: 'example-client',
          redirect_uri: 'http://localhost:5173/oidc/callback-test',
          scope: 'openid profile',
          state: 'test-state',
          nonce: 'test-nonce',
          code_challenge: 'test-challenge',
          code_challenge_method: 'S256',
        })
        await page.goto(`${path}#${fields}`)
      } else {
        await page.goto(path)
      }
      const heading = page.getByRole('heading', { name: title, exact: true })
      await expect(heading).toBeVisible()
      await page.getByRole('button', { name: '切换到深色模式' }).click()
      const parent = (await heading.locator('..').boundingBox())!
      const content = (await page.locator(`.auth-content ${body}`).first().boundingBox())!
      const left = content.x - parent.x
      const right = parent.x + parent.width - content.x - content.width
      expect(left).toBeGreaterThanOrEqual(8)
      expect(left).toBeLessThanOrEqual(16)
      expect(right).toBeCloseTo(left, 0)
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      ).toBeLessThanOrEqual(0)
    })
  }
}

for (const [path, title] of [
  ['/organization/members', '组织成员'],
  ['/audit', '组织审计'],
  ['/platform/accounts', '全局账号'],
  ['/setup/account', '个人账户'],
] as const) {
  test(`content hierarchy page ${path}`, async ({ page, orgApi }) => {
    if (path === '/platform/accounts') {
      installAccounts(orgApi)
    }
    await orgLogin(page)
    await page.goto(path)
    const heading = page.getByRole('heading', { name: title, exact: true })
    await expect(heading).toBeVisible()
    const header = heading.locator('..')
    const titleLeft = await textLeft(heading)
    const description = header.locator('p')
    await expect(description).toBeVisible()
    expect((await textLeft(description)) - titleLeft).toBeGreaterThanOrEqual(8)
    if (path !== '/setup/account') {
      const panel = page.locator('[data-slot="list-panel"]')
      const bodyBox = (await panel.boundingBox())!
      const pageBox = (await page.locator('[data-slot="list-page"]').boundingBox())!
      expect(bodyBox.x - titleLeft).toBeGreaterThanOrEqual(8)
      expect(bodyBox.x - titleLeft).toBeLessThanOrEqual(16)
      expect(pageBox.x + pageBox.width - bodyBox.x - bodyBox.width).toBeCloseTo(
        bodyBox.x - pageBox.x,
        0,
      )
    }
  })
}

test('content hierarchy invitation dialog', async ({ page, orgApi }) => {
  orgApi.modules = ['organization-management', 'resources']
  await orgLogin(page)
  await page.goto('/organization/members')
  await page.getByRole('button', { name: '邀请成员' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  expect(
    await dialog
      .locator('form')
      .evaluate((el) => parseFloat(getComputedStyle(el).paddingInlineStart)),
  ).toBeGreaterThanOrEqual(8)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
})

for (const width of [320, 1440]) {
  test(`content hierarchy navigation indentation at ${width}px`, async ({ page, orgApi }) => {
    orgApi.modules = ['organization-management', 'resources']
    await page.setViewportSize({ width, height: 900 })
    await orgLogin(page)
    if (width === 320) {
      await page.getByRole('button', { name: '展开导航', exact: true }).click()
    }
    const group = page.getByRole('button', { name: '折叠或展开组织与权限分组' })
    const member = group.locator('..').getByRole('link', { name: '组织成员', exact: true })
    await expect(member).toBeVisible()
    const title = await textLeft(group)
    const icon = (await member.locator('svg').boundingBox())!
    expect(icon.x - title).toBeGreaterThanOrEqual(8)
    const bounds = (await group.locator('..').boundingBox())!
    expect(icon.x + icon.width).toBeLessThanOrEqual(bounds.x + bounds.width)
    await group.click()
    await expect(member).toBeHidden()
    await group.click()
    await expect(member).toBeVisible()
    if (width === 1440) {
      await page.getByRole('button', { name: '收起导航', exact: true }).click()
      const collapsedMember = page.getByRole('link', { name: '组织成员', exact: true })
      await expect
        .poll(() =>
          collapsedMember.evaluate((link) => {
            const box = link.getBoundingClientRect()
            const icon = link.querySelector('svg')!.getBoundingClientRect()
            return Math.abs(box.left + box.width / 2 - icon.left - icon.width / 2)
          }),
        )
        .toBeLessThanOrEqual(1)
    }
  })
}
