import '@/styles/index.css'

import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'

import { KeyloAuthFrame } from './auth-frame'
import { ConsoleLayout } from './console-layout'
import { SetupPage } from './setup'
import { SignInPage } from './sign-in'
import { useKeylo } from './store'

vi.mock('@/components/theme-switch', () => ({ ThemeSwitch: () => null }))
vi.mock('@/components/locale-switch', () => ({ LocaleSwitch: () => null }))

// 独立视口使媒体查询、动态视口高度和实际滚动行为都由浏览器计算。
function renderViewport(element: React.ReactNode, width: number, height: number) {
  const frame = document.createElement('iframe')
  frame.style.width = `${width}px`
  frame.style.height = `${height}px`
  frame.style.border = '0'
  document.body.append(frame)
  const doc = frame.contentDocument!
  for (const style of document.querySelectorAll('style')) {
    doc.head.append(style.cloneNode(true))
  }
  const root = createRoot(doc.body.appendChild(doc.createElement('div')))
  root.render(element)
  onTestFinished(() => {
    root.unmount()
    frame.remove()
  })
  return { doc, frame }
}

async function sourceLinks(doc: Document) {
  await expect.poll(() => doc.querySelector('a[href*="/blob/"]')).not.toBeNull()
  const license = doc.querySelector<HTMLAnchorElement>('a[href*="/blob/"]')!
  const source = doc.querySelector<HTMLAnchorElement>('a[href*="/tree/"]')!
  const nav = license.closest('nav')!
  expect(source.target).toBe('_blank')
  expect(license.target).toBe('_blank')
  expect(license.getAttribute('rel')).toContain('noreferrer')
  expect(source.tabIndex).toBe(0)
  expect(license.tabIndex).toBe(0)
  expect(source.compareDocumentPosition(license) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  return { source, license, nav }
}

function expectCentered(nav: HTMLElement, container: HTMLElement) {
  const links = nav.querySelectorAll('a')
  const left = Math.min(...Array.from(links, (link) => link.getBoundingClientRect().left))
  const right = Math.max(...Array.from(links, (link) => link.getBoundingClientRect().right))
  const outer = container.getBoundingClientRect()
  expect(Math.abs((left + right) / 2 - (outer.left + outer.right) / 2)).toBeLessThan(3)
}

async function loginViewport(width: number, height: number) {
  const { doc } = renderViewport(
    <KeyloAuthFrame siteName="Keylo Console">
      <SignInPage available retry={() => undefined} />
    </KeyloAuthFrame>,
    width,
    height,
  )
  const { nav } = await sourceLinks(doc)
  const main = doc.querySelector('main')!
  expect(nav.closest('.auth-content')).toBeNull()
  expectCentered(nav, main)
  expect(nav.getBoundingClientRect().top).toBeGreaterThanOrEqual(
    doc.querySelector('.auth-content')!.getBoundingClientRect().bottom,
  )
  expect(nav.closest('footer')?.parentElement).toBe(main.parentElement)
  return { doc, nav }
}

test('宽屏登录页链接位于页面底部', async () => {
  const { nav } = await loginViewport(1024, 800)
  expect(nav.getBoundingClientRect().bottom).toBeGreaterThan(800 - 45)
})

test('短窄屏登录页可滚动至链接且内容不被遮挡', async () => {
  const { doc, nav } = await loginViewport(360, 420)
  expect(doc.documentElement.scrollHeight).toBeGreaterThan(420)
  doc.defaultView!.scrollTo(0, doc.documentElement.scrollHeight)
  expect(nav.getBoundingClientRect().bottom).toBeLessThanOrEqual(420)
})

test('安装页复用公开页链接位置', async () => {
  const original = useKeylo.getState()
  useKeylo.setState({
    bootstrap: {
      installation: 'setup_required',
      mode: 'standalone-admin',
      site_name: 'Keylo',
      public_url: null,
      mfa_setup_available: true,
      mfa_setup_required: false,
      modules: [],
      login_methods: ['password'],
      api_version: '1',
      csrf_token: 'test-csrf',
    },
  })
  onTestFinished(() => useKeylo.setState(original, true))
  const { doc } = renderViewport(
    <KeyloAuthFrame siteName="Keylo Console">
      <SetupPage />
    </KeyloAuthFrame>,
    900,
    700,
  )
  const { nav } = await sourceLinks(doc)
  expect(nav.closest('.auth-content')).toBeNull()
  expectCentered(nav, doc.querySelector('main')!)
})

test('后台链接在主内容区域底部居中', async () => {
  const { doc } = renderViewport(
    <ConsoleLayout>
      <p>测试内容</p>
    </ConsoleLayout>,
    1024,
    720,
  )
  const { nav } = await sourceLinks(doc)
  const main = doc.querySelector('main')!
  const footer = nav.closest('footer')!
  expect(footer).not.toBeNull()
  expect(footer.getBoundingClientRect().top).toBeGreaterThanOrEqual(
    main.getBoundingClientRect().bottom,
  )
  expectCentered(nav, main)
})
