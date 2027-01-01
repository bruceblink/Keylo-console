import '@/styles/index.css'

import { setLocale } from '@/paraglide/runtime.js'
import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page } from 'vitest/browser'

import { AnnouncementsPage } from './announcements'
import { type Announcement, type Parameter } from './business-contracts'
import { KeyloError, keyloClient } from './client'
import { type Session } from './contracts'
import { DictionariesPage } from './dictionaries'
import { DictionaryJobsPage } from './dictionary-jobs'
import { FilesPage } from './files'
import { ParametersPage } from './parameters'
import { keyloQueries, useKeylo } from './store'

const org = 'org-first'
const scope = { type: 'organization' as const, organizationId: org }
const etag = `"${'a'.repeat(64)}"`
const nextEtag = `"${'b'.repeat(64)}"`
const dictionary = {
  code: 'ticket_type',
  name: 'Ticket type',
  enabled: true,
  is_public: true,
  items: [],
}
const parameter: Parameter = {
  key: 'workbench.announcement_limit',
  value_type: 'integer',
  value: 5,
  default_value: 5,
  overridable: true,
  overridden: false,
}
const announcement: Announcement = {
  id: 'announcement-1',
  scope: 'organization',
  title: 'Notice',
  body: 'Body',
  audience: 'all',
  starts_at: null,
  ends_at: null,
  status: 'draft',
  published_at: null,
  updated_at: '2026-12-26T12:00:00Z',
}
const session: Session = {
  user: { id: 'admin', name: 'Admin' },
  organizations: [{ id: org, name: 'Test' }],
  active_organization_id: org,
  permissions: [],
  platform_permissions: [],
  csrf_token: 'test',
}
function pageData<T>(items: T[]) {
  return { items, pagination: { page: 1, page_size: 20, total: items.length, total_pages: 1 } }
}

async function mount(
  children: ReactNode,
  permissions: Session['permissions'],
  width = 800,
  locale: 'en' | 'zh-CN' = 'en',
  platformPermissions: Session['platform_permissions'] = [],
) {
  const previous = useKeylo.getState()
  const url = window.location.href
  await setLocale(locale, { reload: false })
  window.history.replaceState(null, '', '/dictionaries')
  keyloQueries.clear()
  useKeylo.setState({
    bootstrap: {
      installation: 'ready',
      mode: 'standalone-admin',
      site_name: 'Keylo',
      public_url: null,
      mfa_setup_available: true,
      mfa_setup_required: false,
      modules: ['organization-management', 'resources'],
      login_methods: ['password'],
      api_version: '1',
      csrf_token: 'test',
    },
    session: { ...session, permissions, platform_permissions: platformPermissions },
    scopeVersion: 1,
    deniedPaths: [],
    transitioning: false,
    logoutUncertain: false,
    organizationUncertain: false,
  })
  const host = document.createElement('div')
  host.className = 'dark'
  host.style.width = `${width}px`
  document.body.append(host)
  const root = createRoot(host)
  root.render(
    <StrictMode>
      <QueryClientProvider client={keyloQueries}>{children}</QueryClientProvider>
    </StrictMode>,
  )
  onTestFinished(async () => {
    root.unmount()
    host.remove()
    keyloQueries.clear()
    useKeylo.setState(previous, true)
    window.history.replaceState(null, '', url)
    await setLocale('zh-CN', { reload: false })
    vi.restoreAllMocks()
  })
  return host
}

function checkParameterLayout(host: HTMLElement, record: Parameter, width: number) {
  const table = host.querySelector('table')!
  const cells = [...table.querySelectorAll<HTMLElement>('tbody td')]
  const region = table.parentElement!
  expect(cells).toHaveLength(4)
  expect(table.querySelectorAll('thead th')).toHaveLength(4)
  expect(region.scrollWidth).toBeLessThanOrEqual(region.clientWidth + 1)
  expect(cells[0]!.clientWidth / table.clientWidth).toBeGreaterThanOrEqual(0.43)
  expect(cells[2]!.clientWidth / table.clientWidth).toBeLessThanOrEqual(0.21)
  const name = cells[0]!.querySelector('.business-table-value > .grid > span')!
  const range = document.createRange()
  range.selectNodeContents(name)
  const lines = Array.from(range.getClientRects(), (rect) => rect.width)
  expect(lines.length).toBeLessThanOrEqual(width === 360 ? 1 : 2)
  expect(Math.max(...lines) - Math.min(...lines)).toBeLessThanOrEqual(16)
  const key = cells[0]!.querySelector<HTMLElement>('.business-table-key')!
  expect(key.textContent).toBe(record.key)
  expect(key.getBoundingClientRect().height).toBeLessThanOrEqual(40)
  for (const button of cells[3]!.querySelectorAll('button')) {
    const rect = button.getBoundingClientRect()
    expect(rect.width).toBeGreaterThanOrEqual(40)
    expect(rect.height).toBeGreaterThanOrEqual(40)
    expect(rect.right).toBeLessThanOrEqual(region.getBoundingClientRect().right + 1)
  }
}

test.each([320, 360])('组织参数表在 %ipx 下保留四列和可操作入口', async (width) => {
  const record: Parameter = { ...parameter, key: 'workbench.announcement_limit' }
  vi.spyOn(keyloClient, 'listOrganizationParameters').mockResolvedValue(pageData([record]))
  const host = await mount(
    <ParametersPage scope={scope} />,
    ['organization.parameters.read', 'organization.parameters.write'],
    width - 8,
    'zh-CN',
  )
  await expect.element(page.getByRole('button', { name: '编辑' })).toBeVisible()
  checkParameterLayout(host, record, width)
})

test.each([320, 360])('平台参数表在 %ipx 下保留四列和完整键详情', async (width) => {
  const record: Parameter = { ...parameter, key: 'workbench.announcement_limit' }
  vi.spyOn(keyloClient, 'listPlatformParameters').mockResolvedValue(pageData([record]))
  vi.spyOn(keyloClient, 'getPlatformParameter').mockResolvedValue({ data: record, etag })
  const host = await mount(
    <ParametersPage scope={{ type: 'platform' }} />,
    [],
    width - 8,
    'zh-CN',
    ['platform.parameters.read', 'platform.parameters.write'],
  )
  await expect.element(page.getByRole('button', { name: '编辑' })).toBeVisible()
  checkParameterLayout(host, record, width)
  await page.getByRole('button', { name: '查看详情' }).click()
  await expect
    .element(page.getByRole('dialog').getByText(record.key, { exact: true }))
    .toBeVisible()
})

test.each([320, 360])(
  'English parameter names and status remain readable at %ipx',
  async (width) => {
    vi.spyOn(keyloClient, 'listOrganizationParameters').mockResolvedValue(pageData([parameter]))
    const host = await mount(
      <ParametersPage scope={scope} />,
      ['organization.parameters.read', 'organization.parameters.write'],
      width - 8,
    )
    await expect.element(page.getByRole('button', { name: 'Edit' })).toBeVisible()
    const table = host.querySelector('table')!
    const cells = [...table.querySelectorAll<HTMLElement>('tbody td')]
    const name = cells[0]!.querySelector('.business-table-value > .grid > span')!
    const range = document.createRange()
    range.selectNodeContents(name)
    expect(range.getClientRects().length).toBeLessThanOrEqual(2)
    const text = name.firstChild!
    for (const word of name.textContent!.matchAll(/\S+/g)) {
      range.setStart(text, word.index)
      range.setEnd(text, word.index + word[0].length)
      expect(range.getClientRects().length).toBe(1)
    }
    expect(cells[0]!.clientWidth / table.clientWidth).toBeGreaterThanOrEqual(0.43)
    const status = cells[2]!.querySelector<HTMLElement>('[title="Inherit platform default"]')!
    expect(getComputedStyle(status).display).not.toBe('none')
    expect(status.querySelector('.sr-only')?.textContent).toBe('Inherit platform default')
    const shortStatus = status.firstElementChild!
    range.selectNodeContents(shortStatus)
    expect(range.getClientRects().length).toBe(1)
    expect(range.getBoundingClientRect().width).toBeLessThanOrEqual(cells[2]!.clientWidth + 1)
    for (const word of shortStatus.textContent!.matchAll(/\S+/g)) {
      range.setStart(shortStatus.firstChild!, word.index)
      range.setEnd(shortStatus.firstChild!, word.index + word[0].length)
      expect(range.getClientRects().length).toBe(1)
    }
    for (const header of table.querySelectorAll('th')) {
      range.selectNodeContents(header)
      expect(range.getBoundingClientRect().width).toBeLessThanOrEqual(header.clientWidth + 1)
    }
    expect(table.parentElement!.scrollWidth).toBeLessThanOrEqual(
      table.parentElement!.clientWidth + 1,
    )
  },
)

test('desktop parameter table retains the full status and automatic column layout', async () => {
  vi.spyOn(keyloClient, 'listOrganizationParameters').mockResolvedValue(pageData([parameter]))
  const host = await mount(
    <ParametersPage scope={scope} />,
    ['organization.parameters.read', 'organization.parameters.write'],
    900,
  )
  await expect.element(page.getByRole('button', { name: 'Edit' })).toBeVisible()
  const table = host.querySelector('table')!
  expect(getComputedStyle(table).tableLayout).toBe('auto')
  const status = table.querySelector<HTMLElement>('[title="Inherit platform default"]')!
  expect(getComputedStyle(status).display).toBe('none')
  expect(table.querySelector('tbody td:nth-child(3)')?.textContent).toContain(
    'Inherit platform default',
  )
})

test.each([
  { width: 320, value: true },
  { width: 320, value: false },
  { width: 360, value: true },
  { width: 360, value: false },
])('English parameter values and badges fit at $width px with $value', async ({ width, value }) => {
  const records: Parameter[] = [
    {
      key: 'workbench.show_activity',
      value_type: 'boolean',
      value,
      default_value: false,
      overridable: true,
      overridden: false,
    },
    {
      key: 'workbench.welcome_message',
      value_type: 'string',
      value: '',
      default_value: '',
      overridable: true,
      overridden: false,
    },
  ]
  vi.spyOn(keyloClient, 'listOrganizationParameters').mockResolvedValue(pageData(records))
  vi.spyOn(keyloClient, 'getOrganizationParameter').mockResolvedValue({ data: records[0]!, etag })
  const host = await mount(
    <ParametersPage scope={scope} />,
    ['organization.parameters.read', 'organization.parameters.write'],
    width - 8,
  )
  await expect.element(page.getByRole('button', { name: 'Edit' }).first()).toBeVisible()
  const rows = [...host.querySelectorAll('tbody tr')]
  expect(rows).toHaveLength(2)
  const valueCell = rows[0]!.querySelectorAll('td')[1]!
  const label = valueCell.querySelector<HTMLElement>('[title]')!
  expect(label.title).toBe(value ? 'Enabled' : 'Disabled')
  expect(label.querySelector('[aria-hidden="true"]')?.textContent).toBe(value ? 'Yes' : 'No')
  expect(label.querySelector('.sr-only')?.textContent).toBe(value ? 'Enabled' : 'Disabled')
  expect(rows[1]!.querySelectorAll('td')[1]!.textContent).toBe('—')
  const badge = rows[0]!.querySelector<HTMLElement>('[data-slot="list-status"]')!
  const short = badge.querySelector('[title] > [aria-hidden="true"]')!
  const range = document.createRange()
  range.selectNodeContents(short)
  const text = range.getBoundingClientRect()
  const border = badge.getBoundingClientRect()
  expect(text.left).toBeGreaterThanOrEqual(border.left + 1)
  expect(text.right).toBeLessThanOrEqual(border.right - 1)
  expect(range.getClientRects().length).toBe(1)
  await page.getByRole('button', { name: 'View details' }).first().click()
  await expect
    .poll(
      () => document.querySelector('[role="dialog"] dl')?.querySelectorAll('dd')[2]?.textContent,
    )
    .toBe(value ? 'Enabled' : 'Disabled')
})

test.each([320, 390])(
  'dark English dictionary fields and actions fit a %ipx container',
  async (width) => {
    vi.spyOn(keyloClient, 'listOrganizationDictionaries').mockResolvedValue(pageData([dictionary]))
    const host = await mount(
      <DictionariesPage scope={scope} />,
      ['organization.dictionaries.read', 'organization.dictionaries.write'],
      width,
    )
    await expect.element(page.getByRole('button', { name: 'Edit' })).toBeVisible()
    const row = host.querySelector('[data-slot="table-body"] [data-slot="table-row"]')!
    const cells = [...row.querySelectorAll<HTMLElement>('[data-slot="table-cell"]')]
    expect(cells).toHaveLength(4)
    expect(getComputedStyle(cells[2]!).position).toBe('static')
    const headers = [...host.querySelectorAll<HTMLElement>('thead th')]
    expect(headers).toHaveLength(4)
    const table = row.closest('table')!
    expect(cells[1]!.clientWidth / table.clientWidth).toBeGreaterThanOrEqual(0.27)
    const bounds = table.getBoundingClientRect()
    for (const [index, cell] of cells.entries()) {
      const rect = cell.getBoundingClientRect()
      const header = headers[index]!.getBoundingClientRect()
      expect(rect.left).toBeGreaterThanOrEqual(bounds.left - 1)
      expect(rect.right).toBeLessThanOrEqual(bounds.right + 1)
      expect(Math.abs(rect.left + rect.width / 2 - header.left - header.width / 2)).toBeLessThan(2)
      expect(getComputedStyle(cell).textAlign).toBe('center')
    }
    const status = cells[2]!.getBoundingClientRect()
    const actions = cells[3]!.getBoundingClientRect()
    expect(Math.abs(actions.top - status.top)).toBeLessThan(2)
    expect(
      getComputedStyle(cells[3]!.querySelector('.business-table-buttons')!).justifyContent,
    ).toBe('center')
    expect(
      getComputedStyle(cells[2]!.querySelector('.business-table-value > .flex')!).justifyContent,
    ).toBe('center')
    expect(host.scrollWidth).toBeLessThanOrEqual(host.clientWidth + 1)
  },
)

test('dictionary edit reads a version and requires review after a conflict', async () => {
  let currentEtag = etag
  vi.spyOn(keyloClient, 'listOrganizationDictionaries').mockResolvedValue(pageData([dictionary]))
  const read = vi.spyOn(keyloClient, 'getOrganizationDictionary').mockImplementation(async () => ({
    data: { ...dictionary, name: currentEtag === etag ? dictionary.name : 'Server version' },
    etag: currentEtag,
  }))
  const write = vi
    .spyOn(keyloClient, 'replaceOrganizationDictionary')
    .mockImplementationOnce(async () => {
      currentEtag = nextEtag
      throw new KeyloError(412, { code: 'version_conflict', message: '', request_id: 'test' })
    })
  await mount(<DictionariesPage scope={scope} />, [
    'organization.dictionaries.read',
    'organization.dictionaries.write',
  ])
  await page.getByRole('button', { name: 'Edit' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: 'Name' }).fill('My draft')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await dialog.getByRole('button', { name: 'Confirm changes' }).click()
  await expect.element(dialog.getByText('ticket_type · Server version')).toBeVisible()
  expect(read).toHaveBeenCalled()
  expect(write.mock.calls[0]?.[3]).toBe(etag)
  await expect.element(dialog.getByRole('button', { name: 'Save' })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Confirm changes' }).click()
  await expect.element(dialog.getByRole('textbox', { name: 'Name' })).toHaveValue('My draft')
})

test('parameter editing requires write permission and an overridable organization value', async () => {
  const locked: Parameter = {
    ...parameter,
    key: 'workbench.show_activity',
    value_type: 'boolean',
    value: false,
    default_value: false,
    overridable: false,
  }
  vi.spyOn(keyloClient, 'listOrganizationParameters').mockResolvedValue(
    pageData([parameter, locked]),
  )
  vi.spyOn(keyloClient, 'getOrganizationParameter').mockResolvedValue({ data: parameter, etag })
  await mount(<ParametersPage scope={scope} />, [
    'organization.parameters.read',
    'organization.parameters.write',
  ])
  await expect.element(page.getByRole('button', { name: 'Edit' })).toBeVisible()
  expect(document.querySelectorAll('.business-table-buttons button')).toHaveLength(3)
  await page.getByRole('button', { name: 'Edit' }).click()
  await expect
    .element(page.getByRole('dialog').getByRole('textbox', { name: 'Value' }))
    .toHaveValue('5')
})

test('only draft announcements expose list editing', async () => {
  vi.spyOn(keyloClient, 'listOrganizationAnnouncements').mockResolvedValue(
    pageData([announcement, { ...announcement, id: 'published-1', status: 'published' }]),
  )
  vi.spyOn(keyloClient, 'getOrganizationAnnouncement').mockResolvedValue({
    data: announcement,
    etag,
  })
  await mount(<AnnouncementsPage scope={scope} />, [
    'organization.announcements.read',
    'organization.announcements.write',
  ])
  await expect.element(page.getByRole('button', { name: 'Edit' })).toBeVisible()
  expect(document.querySelectorAll('.business-table-buttons button')).toHaveLength(3)
  await page.getByRole('button', { name: 'Edit' }).click()
  await expect
    .element(page.getByRole('dialog').getByRole('textbox', { name: 'Title' }))
    .toHaveValue('Notice')
})

test('read-only dictionaries keep details without edit or transfer actions', async () => {
  vi.spyOn(keyloClient, 'listOrganizationDictionaries').mockResolvedValue(pageData([dictionary]))
  await mount(<DictionariesPage scope={scope} />, ['organization.dictionaries.read'])
  await expect.element(page.getByRole('button', { name: 'View details' })).toBeVisible()
  await expect.element(page.getByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
  await expect.element(page.getByRole('button', { name: 'Export CSV' })).not.toBeInTheDocument()
})

test('queued jobs can be cancelled only after confirmation', async () => {
  const job = {
    id: '00000000-0000-4000-8000-000000000001',
    kind: 'dictionary_csv_export' as const,
    dictionary_code: dictionary.code,
    status: 'queued' as const,
    attempt_count: 0,
    created_at: '2026-12-26T12:00:00Z',
    updated_at: '2026-12-26T12:00:00Z',
  }
  vi.spyOn(keyloClient, 'listOrganizationJobs').mockResolvedValue(pageData([job]))
  vi.spyOn(keyloClient, 'getOrganizationJob').mockResolvedValue({ data: job, etag })
  const cancel = vi.spyOn(keyloClient, 'cancelOrganizationJob').mockResolvedValue({
    ...job,
    status: 'cancelled',
  })
  await mount(<DictionaryJobsPage scope={scope} />, [
    'organization.dictionaries.read',
    'organization.dictionaries.export',
  ])
  await page.getByRole('button', { name: 'Cancel job' }).click()
  expect(cancel).not.toHaveBeenCalled()
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm changes' }).click()
  await expect.poll(() => cancel.mock.calls.length).toBe(1)
  expect(cancel.mock.calls[0]?.slice(0, 2)).toEqual([org, job.id])
})

test('empty jobs link to dictionaries when the user can read them', async () => {
  vi.spyOn(keyloClient, 'listOrganizationJobs').mockResolvedValue(pageData([]))
  await mount(<DictionaryJobsPage scope={scope} />, [
    'organization.dictionaries.read',
    'organization.dictionaries.export',
  ])
  await expect
    .element(page.getByRole('link', { name: 'Dictionaries' }))
    .toHaveAttribute('href', '/dictionaries')
})

test('file download is available directly only with download permission', async () => {
  const file = {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'example.csv',
    media_type: 'text/csv' as const,
    size_bytes: 4,
    status: 'ready' as const,
    created_at: '2026-12-26T12:00:00Z',
  }
  const result = { blob: new Blob(['test']), filename: file.name }
  vi.spyOn(keyloClient, 'listOrganizationFiles').mockResolvedValue(pageData([file]))
  const download = vi.spyOn(keyloClient, 'downloadOrganizationFile').mockResolvedValue(result)
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
  await mount(<FilesPage scope={scope} />, [
    'organization.files.read',
    'organization.files.download',
  ])
  await page.getByRole('button', { name: 'Download' }).click()
  await expect.poll(() => click.mock.calls.length).toBe(1)
  expect(download.mock.calls[0]?.slice(0, 2)).toEqual([org, file.id])
})
