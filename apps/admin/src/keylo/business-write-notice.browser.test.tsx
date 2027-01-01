import '@/styles/index.css'

import { m } from '@/paraglide/messages.js'
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page } from 'vitest/browser'

import { BusinessWriteNotice, type BusinessWriteNoticeProps } from './business-write-notice'

function mount(status: 'written' | 'expired') {
  const query = vi.fn<() => void>()
  const refresh = vi.fn<() => Promise<void>>().mockResolvedValue()
  function Notice() {
    const [visible, setVisible] = useState(true)
    const writer: BusinessWriteNoticeProps['writer'] = {
      notice: visible
        ? {
            id: 'operation-123',
            result:
              status === 'written'
                ? { status: 'written' }
                : { status: 'unavailable', operation_id: 'operation-123', reason: 'expired' },
          }
        : undefined,
      scope: { type: 'personal', userId: 'user' },
      resource: 'profile',
      feedback: { busy: false, seconds: 0, error: undefined },
      conflict: false,
      blocked: status === 'expired',
      clear: () => setVisible(false),
      query,
      refresh,
    }
    return <BusinessWriteNotice writer={writer} />
  }
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  root.render(<Notice />)
  onTestFinished(() => {
    root.unmount()
    host.remove()
  })
  return { query, refresh }
}

test('成功回执显示操作 ID，可复制并关闭', async () => {
  mount('written')
  await expect.element(page.getByRole('status')).toHaveTextContent(m.business_saved())
  await expect.element(page.getByText(/operation-123/)).toBeVisible()
  await expect.element(page.getByRole('button', { name: m.keylo_operation_copy() })).toBeVisible()
  await page.getByRole('button', { name: m.keylo_dismiss_operation_notice(), exact: true }).click()
  await expect.element(page.getByRole('status')).not.toBeInTheDocument()
})

test('回执过期时保留操作 ID、刷新和查询入口', async () => {
  const { query, refresh } = mount('expired')
  await expect.element(page.getByRole('alert')).toHaveTextContent(m.keylo_operation_expired())
  await expect
    .element(page.getByRole('button', { name: m.keylo_dismiss_operation_notice(), exact: true }))
    .not.toBeInTheDocument()
  await page.getByRole('button', { name: m.keylo_data_refresh() }).click()
  await page.getByRole('button', { name: m.keylo_operation_query() }).click()
  expect(refresh).toHaveBeenCalledOnce()
  expect(query).toHaveBeenCalledOnce()
})
