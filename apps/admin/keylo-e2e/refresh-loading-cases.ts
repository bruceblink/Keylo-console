import { expect, test as base, type Page } from '@playwright/test'

import { ContractServer, failure } from './contract-server'

declare global {
  interface Window {
    keyloRefreshEvents: string[]
  }
}

const test = base.extend<{ api: ContractServer }>({
  api: async ({ page, baseURL }, use) => {
    const api = new ContractServer()
    await api.attach(page, baseURL)
    await use(api)
    expect(api.unexpected).toEqual([])
  },
})

/** 在读取完成前挂起请求，随后继续使用契约服务的真实响应。 */
async function holdRead(page: Page, endpoint: string) {
  let release: () => void = () => undefined
  let requested: () => void = () => undefined
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  const started = new Promise<void>((resolve) => {
    requested = resolve
  })
  await page.route(`**/api/v1${endpoint}`, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.fallback()
      return
    }
    requested()
    await held
    await route.fallback()
  })
  return { release, started }
}

/** 记录刷新期间实际插入的登录界面和历史记录变化，包括短暂过渡。 */
async function watchRefresh(page: Page) {
  await page.addInitScript(() => {
    const events: string[] = []
    window.keyloRefreshEvents = events
    const login = '.auth-brand, input[autocomplete="current-password"]'
    const inspect = (node: Node) => {
      if (node instanceof Element && (node.matches(login) || node.querySelector(login))) {
        events.push(`login:${location.pathname}`)
      }
    }
    new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          inspect(node)
        }
      }
    }).observe(document, { childList: true, subtree: true })
    const replace = history.replaceState.bind(history)
    history.replaceState = (...args) => {
      replace(...args)
      events.push(`replace:${location.pathname}`)
    }
  })
}

async function expectProtectedLoading(page: Page, path = '/dashboard', heading = '管理概览') {
  expect(new URL(page.url()).pathname).toBe(path)
  await expect(page.locator('.auth-brand, input[autocomplete="current-password"]')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: heading })).toHaveCount(0)
  const status = page.locator('[data-slot="page-loading"]')
  await expect(status).toHaveText('正在加载…')
  const offset = await status.evaluate((element) => {
    const content = [...element.children].map((child) => child.getBoundingClientRect())
    // 根元素的布局区域可能因系统滚动条预留宽度而窄于窗口。
    const layout = document.documentElement.getBoundingClientRect()
    return {
      x: Math.abs(
        (Math.min(...content.map((r) => r.left)) + Math.max(...content.map((r) => r.right))) / 2 -
          (layout.left + layout.right) / 2,
      ),
      y: Math.abs(
        (Math.min(...content.map((r) => r.top)) + Math.max(...content.map((r) => r.bottom))) / 2 -
          innerHeight / 2,
      ),
    }
  })
  expect(offset.x).toBeLessThanOrEqual(3)
  expect(offset.y).toBeLessThanOrEqual(3)
  expect(await page.evaluate(() => window.keyloRefreshEvents)).toEqual([])
}

for (const width of [375, 1280]) {
  test(`个人账户刷新等待会话时全页居中 ${width}`, async ({ page, api }) => {
    await page.setViewportSize({ width, height: 800 })
    api.signedIn = true
    await page.goto('/setup/account')
    await expect(page.getByRole('heading', { name: '个人账户' })).toBeVisible()
    const session = await holdRead(page, '/session')
    await watchRefresh(page)
    try {
      await page.reload({ waitUntil: 'domcontentloaded' })
      await session.started
      await expectProtectedLoading(page, '/setup/account', '个人账户')
      session.release()
      await expect(page.getByRole('heading', { name: '个人账户' })).toBeVisible()
      expect(await page.evaluate(() => window.keyloRefreshEvents)).toEqual([])
    } finally {
      session.release()
    }
  })
}

for (const viewport of [
  { width: 1280, height: 800, colorScheme: 'light' as const },
  { width: 375, height: 740, colorScheme: 'dark' as const },
]) {
  test(`受保护页刷新等待入口和会话时保持原页 ${viewport.width}`, async ({ page, api }) => {
    await page.setViewportSize(viewport)
    await page.emulateMedia({ colorScheme: viewport.colorScheme, reducedMotion: 'reduce' })
    api.signedIn = true
    await page.goto('/dashboard')
    await expect(page.getByRole('heading', { name: '管理概览' })).toBeVisible()
    const bootstrap = await holdRead(page, '/bootstrap')
    const session = await holdRead(page, '/session')
    await watchRefresh(page)
    try {
      await page.reload({ waitUntil: 'domcontentloaded' })
      await bootstrap.started
      await expectProtectedLoading(page)
      bootstrap.release()
      await session.started
      await expectProtectedLoading(page)
      await expect(page.locator('[data-slot="page-loading"] svg')).toHaveCSS(
        'animation-name',
        'none',
      )
      session.release()
      await expect(page.getByRole('heading', { name: '管理概览' })).toBeVisible()
      await expect(page).toHaveURL(/\/dashboard$/)
      expect(await page.evaluate(() => window.keyloRefreshEvents)).toEqual([])
    } finally {
      bootstrap.release()
      session.release()
    }
  })
}

test('刷新加载在预留滚动条宽度时仍按布局区域居中', async ({ page, api }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  api.signedIn = true
  await page.goto('/dashboard')
  await expect(page.getByRole('heading', { name: '管理概览' })).toBeVisible()
  const bootstrap = await holdRead(page, '/bootstrap')
  await watchRefresh(page)
  try {
    await page.reload({ waitUntil: 'domcontentloaded' })
    await bootstrap.started
    // 在使用覆盖式滚动条的系统上模拟 10px 的布局宽度差。
    const style = await page.addStyleTag({
      content: 'html { width: calc(100% - 10px) !important; }',
    })
    const reserved = await page.evaluate(
      () => innerWidth - document.documentElement.getBoundingClientRect().width,
    )
    expect(reserved).toBeGreaterThanOrEqual(10)
    await expectProtectedLoading(page)
    await style.evaluate((element) => element.remove())
  } finally {
    bootstrap.release()
  }
  await expect(page.getByRole('heading', { name: '管理概览' })).toBeVisible()
})

test('受保护页刷新遇到 401 后转登录并保留返回地址', async ({ page, api }) => {
  api.signedIn = true
  await page.goto('/dashboard')
  await expect(page.getByRole('heading', { name: '管理概览' })).toBeVisible()
  api.signedIn = false
  const session = await holdRead(page, '/session')
  await watchRefresh(page)
  try {
    await page.reload({ waitUntil: 'domcontentloaded' })
    await session.started
    await expectProtectedLoading(page)
    session.release()
    await expect(page).toHaveURL(/\/sign-in\?return=%2Fdashboard$/)
    await expect(page.getByRole('button', { name: '登录', exact: true })).toBeEnabled()
    const events = await page.evaluate(() => window.keyloRefreshEvents)
    expect(events).not.toContain('login:/dashboard')
  } finally {
    session.release()
  }
})

test('受保护页刷新失败时显示可重试错误并留在原页', async ({ page, api }) => {
  api.signedIn = true
  await page.goto('/dashboard')
  await expect(page.getByRole('heading', { name: '管理概览' })).toBeVisible()
  api.override('GET', '/session', () => failure(503, 'unavailable'))
  await page.reload()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.getByRole('heading', { name: '管理概览' })).toHaveCount(0)
  api.override('GET', '/session', () => ({ status: 200, json: api.session() }))
  await page.getByRole('button', { name: '重试', exact: true }).click()
  await expect(page.getByRole('heading', { name: '管理概览' })).toBeVisible()
})

test('已有会话从根路径进入时不显示登录布局', async ({ page, api }) => {
  api.signedIn = true
  const session = await holdRead(page, '/session')
  await watchRefresh(page)
  try {
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await session.started
    await expect(page).toHaveURL(/\/$/)
    await expect(page.locator('.auth-brand, input[autocomplete="current-password"]')).toHaveCount(0)
    session.release()
    await expect(page).toHaveURL(/\/dashboard$/)
    await expect(page.getByRole('heading', { name: '管理概览' })).toBeVisible()
    expect(await page.evaluate(() => window.keyloRefreshEvents)).toEqual(['replace:/dashboard'])
  } finally {
    session.release()
  }
})

test('根路径等待匿名会话确认后进入登录', async ({ page, api }) => {
  api.signedIn = false
  const session = await holdRead(page, '/session')
  try {
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await session.started
    await expect(page).toHaveURL(/\/$/)
    await expect(page.locator('.auth-brand, input[autocomplete="current-password"]')).toHaveCount(0)
    await expect(page.locator('[data-slot="page-loading"]')).toBeVisible()
    session.release()
    await expect(page).toHaveURL(/\/sign-in$/)
    await expect(page.getByRole('button', { name: '登录', exact: true })).toBeEnabled()
  } finally {
    session.release()
  }
})

test('根路径在未安装时进入初始化', async ({ page, api }) => {
  api.installation = 'setup_required'
  await page.goto('/')
  await expect(page).toHaveURL(/\/setup$/)
  await expect(page.getByLabel('初始化凭据')).toBeVisible()
  expect(api.calls).not.toContain('GET /api/v1/session')
})

for (const signedIn of [true, false]) {
  test(`已安装的初始化入口按会话分流 ${signedIn}`, async ({ page, api }) => {
    api.signedIn = signedIn
    const session = await holdRead(page, '/session')
    try {
      await page.goto('/setup', { waitUntil: 'domcontentloaded' })
      await session.started
      await expect(page).toHaveURL(/\/setup$/)
      await expect(page.locator('.auth-brand')).toHaveCount(0)
      session.release()
      await expect(page).toHaveURL(signedIn ? /\/dashboard$/ : /\/sign-in$/)
      await expect(
        signedIn
          ? page.getByRole('heading', { name: '管理概览' })
          : page.getByRole('button', { name: '登录', exact: true }),
      ).toBeVisible()
    } finally {
      session.release()
    }
  })
}

for (const path of ['/setup/admin', '/unknown']) {
  test(`已登录访问未知地址显示不存在 ${path}`, async ({ page, api }) => {
    api.signedIn = true
    await page.goto(path)
    expect(new URL(page.url()).pathname).toBe(path)
    await expect(page.getByRole('heading', { name: '页面不存在' })).toBeVisible()
    await expect(page.getByRole('heading', { name: '管理概览' })).toHaveCount(0)
  })
  test(`匿名访问未知地址进入登录且不带返回地址 ${path}`, async ({ page, api }) => {
    api.signedIn = false
    await page.goto(path)
    await expect(page).toHaveURL(/\/sign-in$/)
    await expect(page.getByRole('button', { name: '登录', exact: true })).toBeEnabled()
  })
}
