import '@/styles/index.css'

import { m } from '@/paraglide/messages.js'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import {
  ListBody,
  ListCell,
  ListHead,
  ListHeader,
  ListPanel,
  ListRow,
  ListStatus,
  ListTable,
} from './list-panel'

test('表格仅在实际溢出时提示滚动，键盘可滚动且末列操作保持可见', async () => {
  const host = document.createElement('div')
  host.style.width = '320px'
  document.body.append(host)
  const root = createRoot(host)
  root.render(
    <ListPanel>
      <ListTable label="测试列表">
        <ListHeader>
          <ListRow>
            <ListHead className="min-w-[500px]">名称</ListHead>
            <ListHead className="text-end">操作</ListHead>
          </ListRow>
        </ListHeader>
        <ListBody>
          <ListRow>
            <ListCell>记录</ListCell>
            <ListCell className="text-end">
              <button>详情</button>
            </ListCell>
          </ListRow>
        </ListBody>
      </ListTable>
    </ListPanel>,
  )
  onTestFinished(() => {
    root.unmount()
    host.remove()
  })
  await expect.element(page.getByText(m.list_scroll_hint())).toBeVisible()
  const region = host.querySelector<HTMLElement>('[role="region"]')!
  const action = host.querySelector('td:last-child')!
  expect(getComputedStyle(action).position).toBe('sticky')
  region.focus()
  await userEvent.keyboard('{ArrowRight}')
  await expect.poll(() => region.scrollLeft).toBeGreaterThan(0)
  host.style.width = '900px'
  await expect.element(page.getByText(m.list_scroll_hint())).not.toBeInTheDocument()
})

test('短状态不换行，过宽操作列不固定', async () => {
  const host = document.createElement('div')
  host.style.width = '320px'
  document.body.append(host)
  const root = createRoot(host)
  root.render(
    <ListPanel>
      <ListTable label="状态列表">
        <ListHeader>
          <ListRow>
            <ListHead className="min-w-[400px]">状态</ListHead>
            <ListHead className="min-w-[220px] text-end">操作</ListHead>
          </ListRow>
        </ListHeader>
        <ListBody>
          <ListRow>
            <ListCell>
              <ListStatus tone="success">启用 ✓</ListStatus>
            </ListCell>
            <ListCell className="text-end">操作</ListCell>
          </ListRow>
        </ListBody>
      </ListTable>
    </ListPanel>,
  )
  onTestFinished(() => {
    root.unmount()
    host.remove()
  })
  await expect.element(page.getByText(m.list_scroll_hint())).toBeVisible()
  const region = host.querySelector<HTMLElement>('[role="region"]')!
  const action = host.querySelector('td:last-child')!
  const status = page.getByText('启用 ✓').element()
  expect(region.hasAttribute('data-pin-actions')).toBe(false)
  expect(getComputedStyle(action).position).not.toBe('sticky')
  expect(status.getBoundingClientRect().height).toBeLessThan(30)
})
