import '@/styles/index.css'

import { m } from '@/paraglide/messages.js'
import { getLocale, setLocale } from '@/paraglide/runtime.js'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test } from 'vitest'
import { page } from 'vitest/browser'

import { SetupPage } from './setup'
import { SignInPage } from './sign-in'
import { useKeylo } from './store'

function checkInsets(host: HTMLElement) {
  const title = host.querySelector('h1')!
  const content = host.querySelector<HTMLElement>('.content-indent')!
  const style = getComputedStyle(content)
  expect(parseFloat(style.paddingInlineStart)).toBeGreaterThan(0)
  expect(style.paddingInlineStart).toBe(style.paddingInlineEnd)
  expect(content.firstElementChild!.getBoundingClientRect().left).toBeGreaterThan(
    title.getBoundingClientRect().left,
  )
  expect(host.scrollWidth <= host.clientWidth).toBe(true)
}

for (const locale of ['zh-CN', 'en'] as const) {
  for (const dark of [false, true]) {
    test(`320px ${locale} ${dark ? '暗色' : '亮色'}安装与登录缩进`, async () => {
      const previousLocale = getLocale()
      const rootElement = document.documentElement
      const previousDark = rootElement.classList.contains('dark')
      const previousStore = useKeylo.getState()
      await setLocale(locale, { reload: false })
      rootElement.classList.toggle('dark', dark)
      useKeylo.setState({
        bootstrap: {
          installation: 'setup_required',
          mode: 'standalone-admin',
          site_name: 'Keylo',
          public_url: 'http://localhost:5173',
          mfa_setup_available: true,
          mfa_setup_required: true,
          modules: [],
          login_methods: ['password'],
          api_version: '1',
          csrf_token: 'synthetic',
        },
      })
      const host = document.createElement('div')
      host.className = 'bg-background text-foreground'
      host.style.width = '320px'
      host.style.padding = '8px'
      document.body.append(host)
      const root = createRoot(host)
      root.render(<SetupPage />)
      onTestFinished(async () => {
        root.unmount()
        host.remove()
        useKeylo.setState(previousStore, true)
        rootElement.classList.toggle('dark', previousDark)
        await setLocale(previousLocale, { reload: false })
      })
      await expect.poll(() => Boolean(host.querySelector('h1'))).toBe(true)
      checkInsets(host)
      await page.getByLabelText(m.keylo_credential()).fill('synthetic-credential')
      await page.getByRole('button', { name: m.keylo_next() }).click()
      await page.getByLabelText(m.keylo_admin_username()).fill('test-admin')
      await page.getByLabelText(m.keylo_admin_password()).fill('TestPassword1!')
      await page.getByRole('button', { name: m.keylo_next() }).click()
      await expect.poll(() => Boolean(host.querySelector('svg[role="img"]'))).toBe(true)
      expect(host.scrollWidth <= host.clientWidth).toBe(true)
      root.render(<SignInPage available retry={() => {}} />)
      await expect
        .poll(() => Boolean(host.querySelector('form') && !host.querySelector('fieldset:disabled')))
        .toBe(true)
      checkInsets(host)
    })
  }
}
