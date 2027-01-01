import '@/styles/index.css'

import { adminTableFeatures, useTable, type AdminColumnDef } from '@/lib/table'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page } from 'vitest/browser'

import { DataTable } from './data-table'

const data = [{ name: '部门', count: 12 }]
const columns: AdminColumnDef<(typeof data)[number]>[] = [
  { accessorKey: 'name', header: '名称' },
  { accessorKey: 'count', header: '数量', meta: { className: 'w-24 text-end tabular-nums' } },
]

function TestTable({ onSort }: { onSort: (id: string) => void }) {
  const table = useTable({ features: adminTableFeatures, data, columns })
  return <DataTable table={table} sort={{ columns: ['count'], onChange: onSort }} />
}

test('排序表头、按钮和数字单元均与列中心对齐', async () => {
  const host = document.createElement('div')
  host.style.width = '900px'
  document.body.append(host)
  const root = createRoot(host)
  const onSort = vi.fn<(id: string) => void>()
  root.render(<TestTable onSort={onSort} />)
  onTestFinished(() => {
    root.unmount()
    host.remove()
  })
  const sort = page.getByRole('button', { name: '数量' })
  await expect.element(sort).toBeVisible()
  const headers = Array.from(host.querySelectorAll('thead th'))
  for (const header of headers) {
    expect(getComputedStyle(header).textAlign).toBe('center')
  }
  const header = headers[1]!.getBoundingClientRect()
  const button = sort.element().getBoundingClientRect()
  expect(
    Math.abs((button.left + button.right) / 2 - (header.left + header.right) / 2),
  ).toBeLessThan(2)
  const cell = host.querySelectorAll('tbody td')[1]!
  expect(getComputedStyle(cell).textAlign).toBe('center')
  const text = document.createRange()
  text.selectNodeContents(cell)
  const number = text.getBoundingClientRect()
  const column = cell.getBoundingClientRect()
  expect(Math.abs((number.left + number.right - column.left - column.right) / 2)).toBeLessThan(2)
  await sort.click()
  expect(onSort).toHaveBeenCalledWith('count')
})
