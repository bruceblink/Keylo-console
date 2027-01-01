import { expect, test as base, type Page } from '@playwright/test'

import { ContractServer, failure } from './contract-server'

const test = base.extend<{ api: ContractServer }>({
  api: async ({ page, baseURL }, use) => {
    const api = new ContractServer()
    await api.attach(page, baseURL)
    await use(api)
    expect(api.unexpected).toEqual([])
  },
})

for (const width of [390, 1280]) {
  test(`列表加载在 ${width}px 内容区居中，失败后可以重试`, async ({ page, api }) => {
    api.signedIn = true
    api.override('GET', '/session', () => ({
      status: 200,
      json: { ...api.session(), permissions: ['organization.roles.read'] },
    }))
    await page.setViewportSize({ width, height: 800 })
    let release: () => void = () => undefined
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    let markRequested: () => void = () => undefined
    const requested = new Promise<void>((resolve) => {
      markRequested = resolve
    })
    let attempts = 0
    let released = false
    await page.route('**/api/v1/organizations/org-first/roles?*', async (route) => {
      attempts++
      markRequested()
      if (!released) {
        await held
        await route.fulfill(failure(503, 'unavailable'))
      } else {
        await route.fulfill({
          status: 200,
          json: { items: [], pagination: { page: 1, page_size: 20, total: 0, total_pages: 0 } },
        })
      }
    })
    try {
      await page.goto('/organization/roles')
      await requested
      const loading = page.locator('[data-slot="page-loading"]').filter({ hasText: '正在加载' })
      await expect(loading).toBeVisible()
      const measure = () =>
        loading.evaluate((element) => {
          const panel = element.parentElement!
          const area = panel.getBoundingClientRect()
          const children = [...element.children].map((child) => child.getBoundingClientRect())
          const left = Math.min(...children.map((child) => child.left))
          const right = Math.max(...children.map((child) => child.right))
          const contentTop = Math.min(...children.map((child) => child.top))
          const contentBottom = Math.max(...children.map((child) => child.bottom))
          const previous = element.previousElementSibling?.getBoundingClientRect()
          const top = previous?.bottom ?? area.top
          return {
            x: Math.abs((left + right) / 2 - (area.left + area.width / 2)),
            y: Math.abs((contentTop + contentBottom) / 2 - (top + (area.bottom - top) / 2)),
          }
        })
      const measureAt = async (fraction: number) => {
        await loading.evaluate((element, fraction) => {
          const animation = element.querySelector('svg')?.getAnimations()[0]
          if (!animation) {
            return
          }
          const duration = animation.effect?.getTiming().duration
          animation.pause()
          animation.currentTime = typeof duration === 'number' ? duration * fraction : 0
        }, fraction)
        return measure()
      }
      const normal = await measureAt(0)
      const rotated = await measureAt(1 / 8)
      const rotation = await loading.locator('svg').evaluate((icon) => {
        const transform = getComputedStyle(icon).transform
        return {
          animated: icon.getAnimations().length > 0,
          rotated: transform !== 'none' && Math.abs(new DOMMatrix(transform).b) > 0.5,
        }
      })
      expect(!rotation.animated || rotation.rotated).toBe(true)
      expect(normal.x).toBeLessThanOrEqual(2)
      expect(normal.y).toBeLessThanOrEqual(2)
      expect(rotated.x).toBeLessThanOrEqual(2)
      expect(rotated.y).toBeLessThanOrEqual(2)
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await expect
        .poll(() => loading.locator('svg').evaluate((icon) => icon.getAnimations().length))
        .toBe(0)
      const reduced = await measure()
      expect(reduced.x).toBeLessThanOrEqual(2)
      expect(reduced.y).toBeLessThanOrEqual(2)
      released = true
      release()
      await expect(page.getByRole('alert')).toBeVisible()
      await page.getByRole('button', { name: '重试', exact: true }).click()
      await expect(page.getByText('当前组织没有可见角色。')).toBeVisible()
      await expect(loading).toHaveCount(0)
      expect(attempts).toBeGreaterThanOrEqual(2)
    } finally {
      release()
    }
  })
}

/** 挂起指定读取，释放后交给原模拟服务处理。 */
async function holdGet(page: Page, path: string) {
  let release: () => void = () => undefined
  let markRequested: () => void = () => undefined
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  const requested = new Promise<void>((resolve) => {
    markRequested = resolve
  })
  await page.route(`**/api/v1${path}`, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.fallback()
      return
    }
    markRequested()
    await held
    await route.fallback()
  })
  return { release, requested }
}

test(`/sign-in 在入口和会话读取期间保留可输入表单`, async ({ page, api }) => {
  const bootstrap = await holdGet(page, '/bootstrap')
  const session = await holdGet(page, '/session')
  try {
    await page.goto('/sign-in')
    await bootstrap.requested
    await expect(page).toHaveURL(/\/sign-in$/)
    const username = page.getByLabel('用户名', { exact: true })
    const password = page.getByLabel('密码', { exact: true })
    const login = page.getByRole('button', { name: '登录', exact: true })
    await expect(username).toBeEditable()
    await expect(login).toBeDisabled()
    await username.fill('draft-user')
    await password.fill('DraftPassword1!')
    await password.focus()
    const original = await password.elementHandle()
    await password.press('Enter')
    await page.locator('form').evaluate((form: HTMLFormElement) => form.requestSubmit())
    expect(api.calls).not.toContain('POST /api/v1/session')
    bootstrap.release()
    await session.requested
    await expect(login).toBeDisabled()
    await expect(password).toBeFocused()
    await expect(page.getByRole('heading', { name: '管理概览' })).toHaveCount(0)
    session.release()
    await expect(login).toBeEnabled()
    await expect(username).toHaveValue('draft-user')
    await expect(password).toHaveValue('DraftPassword1!')
    await expect(password).toBeFocused()
    expect(await password.evaluate((element, previous) => element === previous, original)).toBe(
      true,
    )
    expect(api.calls.filter((call) => call === 'GET /api/v1/bootstrap')).toHaveLength(1)
    expect(api.calls.filter((call) => call === 'GET /api/v1/session')).toHaveLength(1)
  } finally {
    bootstrap.release()
    session.release()
  }
})

test('已有会话时先验证再进入安全返回页', async ({ page, api }) => {
  api.signedIn = true
  const session = await holdGet(page, '/session')
  try {
    await page.goto('/sign-in?return=%2Fsetup%2Faccount')
    await session.requested
    await expect(page.getByRole('button', { name: '登录', exact: true })).toBeDisabled()
    await expect(page.getByRole('heading', { name: '个人账户' })).toHaveCount(0)
    session.release()
    await expect(page).toHaveURL(/\/setup\/account$/)
    await expect(page.getByRole('heading', { name: '个人账户' })).toBeVisible()
    expect(api.calls).not.toContain('POST /api/v1/session')
  } finally {
    session.release()
  }
})

test('入口确认需要安装后转到初始化', async ({ page, api }) => {
  api.installation = 'setup_required'
  const bootstrap = await holdGet(page, '/bootstrap')
  try {
    await page.goto('/sign-in')
    await bootstrap.requested
    await expect(page.getByRole('button', { name: '登录', exact: true })).toBeDisabled()
    bootstrap.release()
    await expect(page).toHaveURL(/\/setup$/)
    await expect(page.getByLabel('初始化凭据')).toBeVisible()
    expect(api.calls).not.toContain('POST /api/v1/session')
  } finally {
    bootstrap.release()
  }
})

for (const endpoint of ['/bootstrap', '/session'] as const) {
  test(`${endpoint} 失败后需手动重试并保留登录草稿`, async ({ page, api }) => {
    api.override('GET', endpoint, () => failure(503, 'unavailable'))
    await page.goto('/sign-in')
    await expect(page.getByRole('alert')).toBeVisible()
    await expect(page.getByRole('button', { name: '登录', exact: true })).toBeDisabled()
    await page.getByLabel('用户名', { exact: true }).fill('draft-user')
    const calls = api.calls.length
    api.override('GET', endpoint, () =>
      endpoint === '/bootstrap'
        ? { status: 200, json: api.bootstrap() }
        : failure(401, 'unauthenticated'),
    )
    await page.getByRole('button', { name: '重试', exact: true }).click()
    await expect(page.getByRole('button', { name: '登录', exact: true })).toBeEnabled()
    await expect(page.getByLabel('用户名', { exact: true })).toHaveValue('draft-user')
    expect(api.calls.length).toBeGreaterThan(calls)
    expect(api.calls).not.toContain('POST /api/v1/session')
  })
}

test('入口限流后保持登录禁用并显示等待提示', async ({ page, api }) => {
  api.override('GET', '/bootstrap', () => failure(429, 'rate_limited'))
  await page.goto('/sign-in')
  await expect(page.getByRole('alert')).toContainText('请求过于频繁')
  await expect(page.getByRole('button', { name: '登录', exact: true })).toBeDisabled()
  expect(api.calls).not.toContain('POST /api/v1/session')
})
