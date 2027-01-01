import '@/styles/index.css'

import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page } from 'vitest/browser'

import { RecoveryCodesConfirmation } from './recovery-codes-confirmation'

test('确认离线保存前不能继续，离开页面时通知调用方清除码组', async () => {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const confirm = vi.fn<() => void>()
  const discard = vi.fn<() => void>()
  root.render(
    <RecoveryCodesConfirmation
      codes={['synthetic-code-one', 'synthetic-code-two']}
      labels={{
        title: '恢复码',
        instruction: '请离线保存',
        acknowledge: '已离线保存',
        confirm: '继续',
        hidden: '已隐藏',
      }}
      onConfirm={confirm}
      onDiscard={discard}
    />,
  )
  onTestFinished(() => {
    root.unmount()
    host.remove()
  })
  await expect.element(page.getByText('synthetic-code-one')).toBeVisible()
  await expect.element(page.getByRole('button', { name: '继续' })).toBeDisabled()
  await page.getByRole('checkbox', { name: '已离线保存' }).click()
  await page.getByRole('button', { name: '继续' }).click()
  expect(confirm).toHaveBeenCalledOnce()
  window.dispatchEvent(new Event('pagehide'))
  expect(discard).toHaveBeenCalledOnce()
  await expect.poll(() => host.textContent.includes('synthetic-code-one')).toBe(false)
})
