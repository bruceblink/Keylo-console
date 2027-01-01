import '@/styles/index.css'

import { getLocale, setLocale } from '@/paraglide/runtime.js'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page } from 'vitest/browser'

import { AuditPage } from './audit'
import { keyloClient } from './client'
import { InboxFilters } from './inbox-list'
import { InvitationHistoryDrawer } from './invitation-history-drawer'
import { IdentitySourceFilters } from './platform-identity-source-filters'
import { ActiveTrustDomainPicker } from './platform-trust-domain-picker'
import { WorkloadCandidatePicker } from './platform-workload-candidate-picker'
import { useKeylo } from './store'

function mountSearch(content: ReactNode) {
  const previous = useKeylo.getState()
  useKeylo.setState({
    bootstrap: {
      installation: 'ready',
      mode: 'standalone-admin',
      site_name: 'Keylo',
      public_url: null,
      mfa_setup_available: true,
      mfa_setup_required: false,
      modules: ['organization-management'],
      login_methods: ['password'],
      api_version: '1',
      csrf_token: 'test',
    },
    session: {
      user: { id: 'admin', name: 'Admin' },
      organizations: [{ id: 'org-first', name: '测试组织' }],
      active_organization_id: 'org-first',
      permissions: [
        'organization.audit.read',
        'organization.members.read',
        'organization.invitations.create',
      ],
      platform_permissions: ['platform.private_ca.trust_domains.read'],
      csrf_token: 'test',
    },
    scopeVersion: 1,
    deniedPaths: [],
    transitioning: false,
    logoutUncertain: false,
    organizationUncertain: false,
  })
  const result = { items: [], pagination: { page: 1, page_size: 20, total: 0, total_pages: 0 } }
  vi.spyOn(keyloClient, 'listOrganizationAuditEvents').mockResolvedValue(result)
  vi.spyOn(keyloClient, 'listOrganizationInvitations').mockResolvedValue(result)
  vi.spyOn(keyloClient, 'listPlatformWorkloadIdentityCandidates').mockResolvedValue(result)
  vi.spyOn(keyloClient, 'listPlatformTrustDomains').mockResolvedValue(result)
  const host = document.createElement('div')
  host.style.width = 'calc(100% - 48px)'
  document.body.append(host)
  const root = createRoot(host)
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  root.render(<QueryClientProvider client={queries}>{content}</QueryClientProvider>)
  onTestFinished(() => {
    root.unmount()
    host.remove()
    queries.clear()
    useKeylo.setState(previous, true)
    vi.restoreAllMocks()
  })
}

const cases = [
  {
    name: '收件箱',
    input: '#inbox-search',
    content: <InboxFilters filters={{}} onChange={() => {}} />,
  },
  { name: '审计', input: '#audit-action', content: <AuditPage organizationId="org-first" /> },
  {
    name: '身份源',
    input: '#identity-source-search',
    content: <IdentitySourceFilters onChange={() => {}} />,
  },
  {
    name: '邀请历史',
    input: '#invitation-history-search',
    content: (
      <InvitationHistoryDrawer
        organizationId="org-first"
        locked={false}
        onClose={() => {}}
        onReinvite={() => {}}
      />
    ),
  },
  {
    name: '工作负载主体',
    input: '#keylo-workload_create_candidate',
    content: <WorkloadCandidatePicker invalid={false} onChange={() => {}} />,
  },
  {
    name: '信任域',
    input: '#keylo-profile_create_domain',
    content: (
      <ActiveTrustDomainPicker
        invalid={false}
        inactive={false}
        disabled={false}
        onChange={() => {}}
      />
    ),
  },
]

for (const locale of ['zh-CN', 'en'] as const) {
  for (const width of [320, 360, 390, 430]) {
    for (const entry of cases) {
      test(`${entry.name} ${locale} 搜索框和查询按钮在 ${width}px 同行`, async () => {
        const previousLocale = getLocale()
        await setLocale(locale, { reload: false })
        await page.viewport(width, 720)
        onTestFinished(async () => {
          await page.viewport(1024, 720)
          await setLocale(previousLocale, { reload: false })
        })
        mountSearch(entry.content)
        await expect
          .poll(() => document.querySelector(entry.input)?.getBoundingClientRect().height ?? 0)
          .toBeGreaterThan(0)
        const input = document.querySelector<HTMLInputElement>(entry.input)!
        const button =
          input.closest('form')?.querySelector<HTMLButtonElement>('button[type="submit"]') ??
          input.parentElement!.querySelector<HTMLButtonElement>('button')!
        const field = input.getBoundingClientRect()
        const action = button.getBoundingClientRect()
        expect(
          Math.abs(field.top + field.height / 2 - action.top - action.height / 2),
        ).toBeLessThanOrEqual(2)
        expect(field.right).toBeLessThanOrEqual(action.left)
        expect(field.width).toBeGreaterThanOrEqual(entry.input === '#inbox-search' ? 96 : 60)
        expect(action.right).toBeLessThanOrEqual(width)
      })
    }
  }
}
