import '@/styles/index.css'

import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page } from 'vitest/browser'

import { AccountTotp } from './account-totp'
import { KeyloError, keyloClient } from './client'
import * as sessionActions from './session-actions'
import { useKeylo } from './store'

vi.mock('./session-actions', () => ({
  expireSession: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
}))

const enrollment = {
  enrollment_id: 'test-enrollment',
  provisioning_uri: 'otpauth://totp/Keylo:test?secret=JBSWY3DPEHPK3PXP',
  secret: 'JBSWY3DPEHPK3PXP',
  expires_at: new Date(Date.now() + 300_000).toISOString(),
}
const codes = Array.from(
  { length: 10 },
  (_, index) => `${index.toString(16).padStart(8, '0')}-00000000-00000000-00000000`,
)

function mount() {
  const host = document.createElement('div')
  host.style.cssText = 'width:320px;max-width:100%;'
  document.body.append(host)
  const root = createRoot(host)
  root.render(<AccountTotp />)
  onTestFinished(() => {
    root.unmount()
    host.remove()
    vi.restoreAllMocks()
    vi.clearAllMocks()
  })
}

test('按需绑定验证器，取消后清除密钥', async () => {
  const read = vi.spyOn(keyloClient, 'getAccountTotp').mockResolvedValue({
    enabled: false,
    required: false,
    available: true,
  })
  const enroll = vi.spyOn(keyloClient, 'enrollAccountTotp').mockResolvedValue(enrollment)
  mount()
  expect(read).not.toHaveBeenCalled()
  await page.getByRole('button', { name: '管理验证器' }).click()
  await page.getByLabelText('当前密码').fill('test-password')
  await page.getByRole('button', { name: '生成绑定信息' }).click()
  await expect.element(page.getByRole('img', { name: '两步验证二维码' })).toBeVisible()
  await page.getByText('无法扫描？手动输入密钥').click()
  await expect.element(page.getByText(enrollment.secret)).toBeVisible()
  expect(enroll).toHaveBeenCalledWith({ password: 'test-password' }, expect.any(AbortSignal))
  await page.getByRole('button', { name: '取消绑定' }).click()
  expect(document.body.textContent).not.toContain(enrollment.secret)
})

test('强制验证器不提供停用入口', async () => {
  vi.spyOn(keyloClient, 'getAccountTotp').mockResolvedValue({
    enabled: true,
    required: true,
    available: true,
  })
  mount()
  await page.getByRole('button', { name: '管理验证器' }).click()
  await expect.element(page.getByText('当前账号必须使用验证器。')).toBeVisible()
  expect(document.body.textContent).not.toContain('停用验证器')
})

test('会话范围变化清除已生成的绑定信息', async () => {
  vi.spyOn(keyloClient, 'getAccountTotp').mockResolvedValue({
    enabled: false,
    required: false,
    available: true,
  })
  vi.spyOn(keyloClient, 'enrollAccountTotp').mockResolvedValue(enrollment)
  const previous = useKeylo.getState().scopeVersion
  mount()
  await page.getByRole('button', { name: '管理验证器' }).click()
  await page.getByLabelText('当前密码').fill('test-password')
  await page.getByRole('button', { name: '生成绑定信息' }).click()
  await expect.element(page.getByRole('img', { name: '两步验证二维码' })).toBeVisible()
  useKeylo.setState({ scopeVersion: previous + 1 })
  await expect.element(page.getByRole('button', { name: '管理验证器' })).toBeVisible()
  expect(document.body.innerHTML).not.toContain(enrollment.provisioning_uri)
  onTestFinished(() => useKeylo.setState({ scopeVersion: previous }))
})

test('验证失败保留绑定信息，成功后清除会话', async () => {
  vi.spyOn(keyloClient, 'getAccountTotp').mockResolvedValue({
    enabled: false,
    required: false,
    available: true,
  })
  vi.spyOn(keyloClient, 'enrollAccountTotp').mockResolvedValue(enrollment)
  const verify = vi
    .spyOn(keyloClient, 'enableAccountTotp')
    .mockRejectedValueOnce(
      new KeyloError(403, { code: 'invalid_credentials', message: '', request_id: '' }),
    )
    .mockResolvedValueOnce({ enabled: true, recovery_codes: codes })
  const expire = vi.mocked(sessionActions.expireSession)
  mount()
  await page.getByRole('button', { name: '管理验证器' }).click()
  await page.getByLabelText('当前密码').fill('test-password')
  await page.getByRole('button', { name: '生成绑定信息' }).click()
  await page.getByLabelText('验证码', { exact: true }).fill('012345')
  await page.getByRole('button', { name: '验证并启用' }).click()
  await expect.element(page.getByRole('alert')).toBeVisible()
  await page.getByLabelText('验证码', { exact: true }).fill('123456')
  await page.getByRole('button', { name: '验证并启用' }).click()
  await expect.element(page.getByRole('heading', { name: '离线恢复码' })).toBeVisible()
  expect(expire).not.toHaveBeenCalled()
  await page.getByRole('checkbox', { name: '我已将全部恢复码离线保存' }).click()
  await page.getByRole('button', { name: '确认保存并继续' }).click()
  await expect.poll(() => expire.mock.calls.length).toBe(1)
  expect(verify).toHaveBeenLastCalledWith(
    { enrollment_id: enrollment.enrollment_id, code: '123456', recovery_codes: true },
    expect.any(AbortSignal),
  )
})

test('停用须提供密码和当前验证码', async () => {
  vi.spyOn(keyloClient, 'getAccountTotp').mockResolvedValue({
    enabled: true,
    required: false,
    available: true,
  })
  const disable = vi.spyOn(keyloClient, 'disableAccountTotp').mockResolvedValue({ enabled: false })
  mount()
  await page.getByRole('button', { name: '管理验证器' }).click()
  await page.getByLabelText('当前密码').fill('test-password')
  await page.getByLabelText('验证码', { exact: true }).fill('123456')
  await page.getByRole('button', { name: '停用验证器' }).click()
  await expect.poll(() => disable.mock.calls.length).toBe(1)
  expect(disable).toHaveBeenCalledWith(
    { password: 'test-password', code: '123456' },
    expect.any(AbortSignal),
  )
})

test('绑定到期或页面离开时移除敏感信息', async () => {
  vi.spyOn(keyloClient, 'getAccountTotp').mockResolvedValue({
    enabled: false,
    required: false,
    available: true,
  })
  vi.spyOn(keyloClient, 'enrollAccountTotp').mockResolvedValue({
    ...enrollment,
    expires_at: new Date(Date.now() - 1000).toISOString(),
  })
  mount()
  await page.getByRole('button', { name: '管理验证器' }).click()
  await page.getByLabelText('当前密码').fill('test-password')
  await page.getByRole('button', { name: '生成绑定信息' }).click()
  await expect.element(page.getByText('绑定信息已过期。请重新输入密码生成绑定信息。')).toBeVisible()
  expect(document.body.textContent).not.toContain(enrollment.secret)
  window.dispatchEvent(new Event('pagehide'))
  await expect.element(page.getByRole('button', { name: '管理验证器' })).toBeVisible()
})

test('切到验证器应用时隐藏密钥，返回后仍可验证', async () => {
  vi.spyOn(keyloClient, 'getAccountTotp').mockResolvedValue({
    enabled: false,
    required: false,
    available: true,
  })
  vi.spyOn(keyloClient, 'enrollAccountTotp').mockResolvedValue(enrollment)
  const verify = vi
    .spyOn(keyloClient, 'enableAccountTotp')
    .mockResolvedValue({ enabled: true, recovery_codes: codes })
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  mount()
  await page.getByRole('button', { name: '管理验证器' }).click()
  await page.getByLabelText('当前密码').fill('test-password')
  await page.getByRole('button', { name: '生成绑定信息' }).click()
  await page.getByText('无法扫描？手动输入密钥').click()
  await expect.element(page.getByText(enrollment.secret)).toBeVisible()
  visibility.mockReturnValue('hidden')
  document.dispatchEvent(new Event('visibilitychange'))
  await expect.poll(() => document.body.textContent.includes(enrollment.secret)).toBe(false)
  visibility.mockReturnValue('visible')
  document.dispatchEvent(new Event('visibilitychange'))
  await page.getByLabelText('验证码', { exact: true }).fill('123456')
  await page.getByRole('button', { name: '验证并启用' }).click()
  await expect.poll(() => verify.mock.calls.length).toBe(1)
})
