import '@/styles/index.css'

import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { SetupPage } from './setup'
import { SignInPage } from './sign-in'
import { useKeylo } from './store'

function render(element: React.ReactNode, cleanup?: () => void) {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  root.render(element)
  onTestFinished(() => {
    root.unmount()
    host.remove()
    cleanup?.()
  })
}

function renderSetup() {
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
  render(<SetupPage />, () => useKeylo.setState(original, true))
}

test('初始化必填提示在离开空字段后保留，输入有效值后清除', async () => {
  renderSetup()
  await page.getByLabelText('站点名称').fill('')
  await page.getByRole('button', { name: '下一步' }).click()
  const credential = page.getByLabelText('初始化凭据')
  const site = page.getByRole('textbox', { name: '站点名称' })
  await expect.element(credential).toHaveAttribute('aria-invalid', 'true')
  await expect.element(site).toHaveAttribute('aria-invalid', 'true')
  await userEvent.tab()
  await userEvent.tab()
  await expect.element(credential).toHaveAttribute('aria-invalid', 'true')
  await expect.element(site).toHaveAttribute('aria-invalid', 'true')
  await site.fill('Test site')
  await expect.element(site).toHaveAttribute('aria-invalid', 'false')
})

test('登录必填提示在离开空字段后保留', async () => {
  render(<SignInPage available retry={() => undefined} />)
  await page.getByRole('button', { name: '登录' }).click()
  const username = page.getByRole('textbox', { name: '用户名' })
  const password = page.getByLabelText('密码')
  await userEvent.tab()
  await userEvent.tab()
  await expect.element(username).toHaveAttribute('aria-invalid', 'true')
  await expect.element(password).toHaveAttribute('aria-invalid', 'true')
  await username.fill('admin')
  await expect.element(username).toHaveAttribute('aria-invalid', 'false')
})

test('登录密码可显示和隐藏，并保留输入值', async () => {
  render(<SignInPage available retry={() => undefined} />)
  const password = page.getByLabelText('密码')
  await password.fill('Example9!')
  await expect.element(password).toHaveAttribute('type', 'password')
  await page.getByRole('button', { name: '显示密码' }).click()
  await expect.element(password).toHaveAttribute('type', 'text')
  await expect.element(password).toHaveValue('Example9!')
  await page.getByRole('button', { name: '隐藏密码' }).click()
  await expect.element(password).toHaveAttribute('type', 'password')
})

test('安装凭据保持掩码，管理员密码可显示和隐藏', async () => {
  renderSetup()
  const credential = page.getByLabelText('初始化凭据')
  await credential.fill('example-credential')
  await expect.element(credential).toHaveAttribute('type', 'password')
  await page.getByRole('textbox', { name: '站点名称' }).fill('Example')
  await page.getByRole('button', { name: '下一步' }).click()
  const username = page.getByLabelText('管理员用户名')
  const password = page.getByLabelText('管理员密码')
  await userEvent.keyboard('admin-test')
  await userEvent.tab()
  await userEvent.keyboard('Example9!')
  await expect.element(username).toHaveValue('admin-test')
  await expect.element(password).toHaveValue('Example9!')
  await page.getByRole('button', { name: '显示密码' }).click()
  await expect.element(password).toHaveAttribute('type', 'text')
  await page.getByRole('button', { name: '隐藏密码' }).click()
  await expect.element(password).toHaveAttribute('type', 'password')
})
