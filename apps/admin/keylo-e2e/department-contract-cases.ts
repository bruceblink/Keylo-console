import { expect, type Page } from '@playwright/test'

import { failure } from './contract-server'
import { DepartmentContract, departmentPermissions } from './department-contract-server'
import { test } from './org-contract-cases'
import { orgPath } from './org-contract-server'
import { finishStepUp, orgLogin } from './org-contract-ui'

async function open(page: Page) {
  await orgLogin(page)
  await page.goto('/organization/departments')
  await expect(page.getByRole('heading', { name: '组织部门' })).toBeVisible()
}

async function detail(page: Page, name: string) {
  await page.getByRole('button', { name, exact: true }).click()
  return page.getByRole('dialog', { name: '部门详情' })
}

async function create(page: Page, code: string, name: string, child = false) {
  await page.getByRole('button', { name: child ? '新建下级' : '新建部门', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '新建部门' })
  await dialog.getByLabel('部门编码', { exact: true }).fill(code)
  await dialog.getByLabel('部门名称', { exact: true }).fill(name)
  await dialog.getByRole('button', { name: '确认新建' }).click()
  await expect(
    page.getByRole('dialog', { name: '部门详情' }).getByText(code, { exact: true }),
  ).toBeVisible()
}

test('department hierarchy supports create, move, status and browsing', async ({
  page,
  orgApi,
}) => {
  const state = new DepartmentContract(orgApi)
  await open(page)
  await create(page, 'OPS', '运营部')
  let drawer = page.getByRole('dialog', { name: '部门详情' })
  await drawer.getByRole('button', { name: '新建下级' }).click()
  let form = page.getByRole('dialog', { name: '新建部门' })
  await form.getByLabel('部门编码').fill('CHILD')
  await form.getByLabel('部门名称').fill('下级部门')
  await form.getByRole('button', { name: '确认新建' }).click()
  await expect(drawer.getByText('CHILD', { exact: true })).toBeVisible()
  expect(state.writes[1]?.body).toMatchObject({ parent_id: 'department-1' })
  await drawer.getByRole('button', { name: '关闭' }).click()
  drawer = await detail(page, '运营部')
  await drawer.getByRole('button', { name: '停用部门' }).click()
  let confirm = page.getByRole('dialog', { name: '停用部门' })
  await confirm.getByRole('button', { name: '确认停用' }).click()
  await expect(
    confirm.getByRole('alert').filter({
      hasText: '当前部门层级或状态不允许此操作，请检查上级和下级部门。',
    }),
  ).toBeVisible()
  await expect(
    confirm.getByText('当前公告状态不允许此操作。请刷新后选择可用操作。', { exact: true }),
  ).toHaveCount(0)
  await confirm.getByRole('button', { name: '取消' }).click()
  await drawer.getByRole('button', { name: '查看下级' }).click()
  await expect(page.getByRole('button', { name: '返回上级' })).toBeVisible()
  drawer = await detail(page, '下级部门')
  await drawer.getByRole('button', { name: '编辑部门' }).click()
  form = page.getByRole('dialog', { name: '编辑部门' })
  await form.getByRole('button', { name: '无上级部门' }).click()
  await form.getByRole('button', { name: '保存部门' }).click()
  await expect(drawer.getByText('无上级部门', { exact: true })).toBeVisible()
  await drawer.getByRole('button', { name: '关闭' }).click()
  await page.getByRole('button', { name: '返回上级' }).click()
  drawer = await detail(page, '运营部')
  await drawer.getByRole('button', { name: '停用部门' }).click()
  confirm = page.getByRole('dialog', { name: '停用部门' })
  await confirm.getByRole('button', { name: '取消' }).click()
  await drawer.getByRole('button', { name: '停用部门' }).click()
  await confirm.getByRole('button', { name: '确认停用' }).click()
  await drawer.getByRole('button', { name: '启用部门' }).click()
  await page
    .getByRole('dialog', { name: '启用部门' })
    .getByRole('button', { name: '确认启用' })
    .click()
  await expect(drawer.getByRole('button', { name: '停用部门' })).toBeVisible()
  expect(state.writes.map((w) => w.method)).toEqual(['POST', 'POST', 'PUT', 'PUT', 'PUT', 'PUT'])
  expect(state.writes.every((w) => /^[A-Za-z0-9_-]{16,64}$/.test(w.key))).toBe(true)
})

test('department list filters, paginates and recovers from read failure', async ({
  page,
  orgApi,
}) => {
  const state = new DepartmentContract(orgApi)
  for (let i = 0; i < 21; i++) {
    state.add({ code: `D${i}`, name: `部门 ${i}`, parent_id: null, sort_order: i })
  }
  await open(page)
  await page.getByRole('button', { name: '下一页' }).click()
  await expect(page.getByRole('button', { name: '部门 20', exact: true })).toBeVisible()
  await page.getByPlaceholder('搜索部门编码或名称').fill('D20')
  await expect(page.getByRole('button', { name: '部门 20', exact: true })).toBeVisible()
  await page.getByLabel('部门状态', { exact: true }).selectOption('disabled')
  await expect(page.getByText('没有符合条件的部门')).toBeVisible()
  await page.getByLabel('部门状态', { exact: true }).selectOption('')
  orgApi.readFailure = { path: `/api/v1${orgPath}/departments`, status: 503, code: 'unavailable' }
  await page.getByRole('button', { name: '刷新数据' }).click()
  await expect(page.getByRole('button', { name: '重试', exact: true })).toBeVisible()
  orgApi.readFailure = undefined
  await page.getByRole('button', { name: '重试', exact: true }).click()
  await expect(page.getByRole('button', { name: '部门 20', exact: true })).toBeVisible()
})

test('department edits require rechecking a conflict and stop when permission is revoked', async ({
  page,
  orgApi,
}) => {
  const state = new DepartmentContract(orgApi)
  state.add({ code: 'OPS', name: '运营部', parent_id: null, sort_order: 0 })
  await open(page)
  const drawer = await detail(page, '运营部')
  await drawer.getByRole('button', { name: '编辑部门' }).click()
  const form = page.getByRole('dialog', { name: '编辑部门' })
  await form.getByLabel('部门名称').fill('新名称')
  state.nextFailure = { status: 412, code: 'version_conflict' }
  await form.getByRole('button', { name: '保存部门' }).click()
  await expect(form.getByRole('button', { name: '重新读取部门' })).toBeVisible()
  await form.getByRole('button', { name: '重新读取部门' }).click()
  await expect(form.getByLabel('部门名称')).toHaveValue('运营部')
  await form.getByLabel('部门名称').fill('再次修改')
  orgApi.permissions = [departmentPermissions[0]!]
  state.nextFailure = { status: 403, code: 'permission_denied' }
  await form.getByRole('button', { name: '保存部门' }).click()
  await expect(form).toHaveCount(0)
  await expect(page.getByRole('button', { name: '编辑部门' })).toHaveCount(0)
  expect(state.writes).toHaveLength(2)
})

test('department verification preserves the original write', async ({ page, orgApi }) => {
  const state = new DepartmentContract(orgApi)
  orgApi.stepUp = true
  await open(page)
  await page.getByRole('button', { name: '新建部门' }).click()
  const dialog = page.getByRole('dialog', { name: '新建部门' })
  await dialog.getByLabel('部门编码').fill('OPS')
  await dialog.getByLabel('部门名称').fill('运营部')
  await dialog.getByRole('button', { name: '确认新建' }).click()
  await finishStepUp(page)
  await expect(page.getByRole('dialog', { name: '部门详情' })).toBeVisible()
  expect(state.writes).toHaveLength(2)
  expect(state.writes[1]).toEqual({ ...state.writes[0], proof: 'org-proof' })
})

test('uncertain department write queries its receipt without a second write', async ({
  page,
  orgApi,
}) => {
  const state = new DepartmentContract(orgApi)
  state.add({ code: 'OPS', name: '运营部', parent_id: null, sort_order: 0 })
  let reads = 0
  orgApi.override('PUT', `${orgPath}/departments/department-1/status`, (request) => {
    const key = request.headers()['idempotency-key']!
    orgApi.override('GET', `/operations/${key}`, () => {
      reads++
      if (reads === 1) {
        return failure(404, 'not_found')
      }
      return {
        status: 200,
        json: {
          operation_id: key,
          status: 'completed',
          resource_id: 'department-1',
          audit_event_id: 'event-1',
        },
      }
    })
    return failure(503, 'unavailable')
  })
  await open(page)
  const drawer = await detail(page, '运营部')
  await drawer.getByRole('button', { name: '停用部门' }).click()
  const dialog = page.getByRole('dialog', { name: '停用部门' })
  await dialog.getByRole('button', { name: '确认停用' }).click()
  await expect(dialog.getByRole('button', { name: '查询结果' })).toBeVisible()
  await dialog.getByRole('button', { name: '查询结果' }).click()
  await expect(dialog).toHaveCount(0)
  expect(
    orgApi.calls.filter((call) => call === `PUT /api/v1${orgPath}/departments/department-1/status`),
  ).toHaveLength(1)
  expect(reads).toBe(2)
})
