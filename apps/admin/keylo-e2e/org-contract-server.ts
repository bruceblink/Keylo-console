import { type Request } from '@playwright/test'

import { ContractServer, failure, type Reply } from './contract-server'

export const orgPermissions = [
  'organization.audit.read',
  'organization.invitations.create',
  'organization.members.read',
  'organization.members.roles.read',
  'organization.members.roles.write',
  'organization.roles.read',
]
export const orgPath = '/organizations/org-first'
const memberPath = `${orgPath}/members/member-one/roles`
export const etag = `"${'a'.repeat(64)}"`
export const nextEtag = `"${'b'.repeat(64)}"`
export const memberRole = {
  id: 'keylo-console-org-member',
  name: 'organization_member',
  status: 'active',
  permissions: [],
  grantable: true,
  removable: true,
}
export const adminRole = {
  id: 'keylo-console-org-admin',
  name: 'organization_admin',
  status: 'active',
  permissions: orgPermissions,
  grantable: true,
  removable: true,
}
const members = [
  { id: 'member-one', user_id: 'user-member', name: 'Example member', status: 'active' },
  { id: 'member-two', user_id: 'user-protected', name: 'Protected member', status: 'active' },
]

function visibleMembers(large: boolean) {
  return large
    ? [
        ...members,
        ...Array.from({ length: 19 }, (_, i) => ({
          id: `member-extra-${i}`,
          user_id: `user-extra-${i}`,
          name: `Extra member ${i}`,
          status: 'active',
        })),
      ]
    : members
}

function paginate<T>(items: T[], url: URL) {
  const page = Number(url.searchParams.get('page') ?? 1)
  const size = Number(url.searchParams.get('page_size') ?? 20)
  return {
    items: items.slice((page - 1) * size, page * size),
    pagination: {
      page,
      page_size: size,
      total: items.length,
      total_pages: Math.ceil(items.length / size),
    },
  }
}

// 按接口时间边界生成连续空桶，供工作台模拟请求使用。
function dashboardMetrics(url: URL, scope: 'organization' | 'platform') {
  const ranges = { '7d': [7, 1], '30d': [30, 1], '13w': [13, 7] } as const
  const values = url.searchParams.getAll('range')
  const range = values[0] ?? '30d'
  if (
    values.length > 1 ||
    [...url.searchParams.keys()].some((key) => key !== 'range') ||
    !['7d', '30d', '13w'].includes(range)
  ) {
    return failure(400, 'invalid_input')
  }
  const [count, days] = ranges[range as keyof typeof ranges]
  const width = days * 86_400_000
  const end = Date.parse('2026-12-27T12:00:00Z')
  const start = end - count * width
  const iso = (time: number) => new Date(time).toISOString()
  const zero = () => ({ total: 0, success: 0, failed: 0, denied: 0, system: 0 })
  return {
    status: 200,
    json: {
      scope,
      ...(scope === 'organization' ? { organization_id: 'org-first' } : {}),
      range,
      status: 'available',
      basis: 'recorded_audit_events',
      coverage: 'unknown',
      observed_at: iso(end),
      window_start: iso(start),
      previous_start: iso(start - count * width),
      current: zero(),
      previous: zero(),
      buckets: Array.from({ length: count }, (_, index) => ({
        start: iso(start + index * width),
        end: iso(start + (index + 1) * width),
        current: zero(),
        previous: zero(),
      })),
    },
  }
}

// 使用与指标相同的时间窗口生成详情测试响应。
function dashboardInsights(
  url: URL,
  scope: 'organization' | 'platform',
  sample: boolean,
  observedOffset: number,
) {
  const metrics = dashboardMetrics(url, scope)
  if (metrics.status !== 200) {
    return metrics
  }
  const range = url.searchParams.get('range') ?? '30d'
  const days = range === '7d' ? 7 : range === '13w' ? 91 : 30
  const end = Date.parse('2026-12-27T12:00:00Z') + observedOffset
  const window = days * 86_400_000
  return {
    status: 200,
    json: {
      scope,
      ...(scope === 'organization' ? { organization_id: 'org-first' } : {}),
      range,
      status: 'available',
      basis: 'recorded_audit_events',
      coverage: 'unknown',
      observed_at: new Date(end).toISOString(),
      window_start: new Date(end - window).toISOString(),
      previous_start: new Date(end - 2 * window).toISOString(),
      management_users: { current: sample ? 2 : 0, previous: 0 },
      modules: {
        total: sample ? 3 : 0,
        top: sample
          ? [
              { module: 'dictionaries', count: 2 },
              { module: 'announcements', count: 1 },
            ].sort((a, b) => b.count - a.count)
          : [],
      },
      recent: sample
        ? [
            {
              id: 'event-3',
              action: 'dictionary.create',
              module: 'dictionaries',
              result: 'success',
              occurred_at: '2026-12-27T11:00:00Z',
            },
            {
              id: 'event-2',
              action: 'announcement.publish',
              module: 'announcements',
              result: 'failed',
              occurred_at: '2026-12-27T10:00:00Z',
            },
            {
              id: 'event-1',
              action: 'dictionary.replace',
              module: 'dictionaries',
              result: 'success',
              occurred_at: '2026-12-27T09:00:00Z',
            },
          ]
        : [],
    },
  }
}

type Write = { path: string; key: string; match?: string; proof?: string; body: unknown }

// 仅模拟组织接口。写入记录保留在测试内，用于核对复验和回执的请求约定。
export class OrgContractServer extends ContractServer {
  permissions = [...orgPermissions]
  secondPermissions: string[] = []
  platformPermissions: string[] = []
  revokePlatformDashboard = false
  insightsSample = false
  insightsObservedOffset = 0
  modules = ['organization-management']
  writes: Write[] = []
  reads: string[] = []
  stepUp = false
  writeStatus?: number
  writeCode?: string
  receiptStatus: 'completed' | 'failed' | 'expired' | 'missing' | 'processing' | 'unavailable' =
    'completed'
  receiptDelivery?: 'sent' | 'failed'
  receiptLimited = false
  delivery: 'sent' | 'failed' = 'sent'
  acceptFailure?: 'invitation_unavailable' | 'account_exists'
  largeLists = false
  readFailure?: { path: string; status: number; code: string }
  roleIds = [memberRole.id]
  protectedMemberRoleIds = [memberRole.id]
  version = etag
  private verified = false

  override session() {
    const session = super.session()
    return {
      ...session,
      permissions: this.selected === 'org-first' ? this.permissions : this.secondPermissions,
      platform_permissions: this.platformPermissions,
      csrf_token: `csrf-${this.selected}`,
    }
  }

  override bootstrap() {
    return { ...super.bootstrap(), modules: this.modules }
  }

  private roles(member: string) {
    return {
      member_id: member,
      role_ids: member === 'member-one' ? this.roleIds : this.protectedMemberRoleIds,
      has_protected_roles: member === 'member-two',
      protected_roles: [],
    }
  }

  private write(request: Request): Reply {
    const headers = request.headers()
    const path = new URL(request.url()).pathname
    const record = {
      path,
      key: headers['idempotency-key'],
      match: headers['if-match'],
      proof: headers['x-step-up-proof'],
      body: request.postDataJSON(),
    }
    this.writes.push(record)
    if (!record.key || (request.method() === 'PUT' && !record.match)) {
      this.unexpected.push('组织写入缺少操作 ID 或版本')
      return failure(400, 'validation_failed')
    }
    if (this.stepUp && !record.proof) {
      return failure(428, 'step_up_required', { verification_id: 'verify-org' })
    }
    if (this.stepUp && (!this.verified || record.proof !== 'org-proof')) {
      this.unexpected.push('组织写入复验证明无效')
      return failure(403, 'permission_denied')
    }
    this.verified = false
    if (this.writeStatus === 412) {
      this.version = nextEtag
    }
    if (this.writeStatus) {
      return failure(this.writeStatus, this.writeCode ?? 'conflict')
    }
    if (request.method() === 'POST') {
      const { recipient } = record.body as { recipient: string }
      return {
        status: 201,
        json: {
          id: 'invite-one',
          recipient,
          expires_at: '2027-12-27T12:00:00Z',
          delivery_status: this.delivery,
        },
      }
    }
    const member = path.includes('/member-two/') ? 'member-two' : 'member-one'
    const ids = (record.body as { role_ids: string[] }).role_ids
    if (member === 'member-two') {
      this.protectedMemberRoleIds = ids
    } else {
      this.roleIds = ids
    }
    this.version = nextEtag
    return { status: 200, json: this.roles(member), headers: { ETag: this.version } }
  }

  protected override defaultReply(key: string, request: Request): Reply {
    const url = new URL(request.url())
    const path = url.pathname.replace('/api/v1', '')
    const reply = this.operationReply(path)
    if (reply) {
      return reply
    }
    if (path === '/platform/dashboard/metrics' || path === '/platform/dashboard/insights') {
      this.reads.push(`${path}${url.search}`)
      if (!this.signedIn) {
        return failure(401, 'unauthenticated')
      }
      if (
        !this.modules.includes('resources') ||
        !this.modules.includes('organization-management')
      ) {
        return failure(404, 'not_found')
      }
      if (!this.platformPermissions.includes('platform.audit.read')) {
        return failure(403, 'permission_denied')
      }
      if (this.revokePlatformDashboard) {
        this.platformPermissions = []
        return failure(403, 'permission_denied')
      }
      return path.endsWith('/insights')
        ? dashboardInsights(url, 'platform', this.insightsSample, this.insightsObservedOffset)
        : dashboardMetrics(url, 'platform')
    }
    if (!path.startsWith('/organizations/')) {
      return super.defaultReply(key, request)
    }
    return this.organizationReply(key, request, path, url)
  }

  private operationReply(path: string): Reply | undefined {
    if (path === '/session/step-up') {
      this.verified = true
      return { status: 200, json: { proof: 'org-proof', expires_in: 300 } }
    }
    if (path === '/invitations/accept') {
      return this.acceptFailure
        ? failure(this.acceptFailure === 'account_exists' ? 409 : 403, this.acceptFailure)
        : {
            status: 201,
            json: { organization_id: 'org-first', member_id: 'member-one', user_id: 'user-member' },
          }
    }
    if (path.startsWith('/operations/')) {
      this.reads.push(path)
      const operation_id = path.slice('/operations/'.length)
      if (this.receiptLimited) {
        return failure(429, 'rate_limited')
      }
      if (this.receiptStatus === 'expired') {
        return failure(410, 'expired')
      }
      if (this.receiptStatus === 'missing') {
        return failure(404, 'not_found')
      }
      if (this.receiptStatus === 'unavailable') {
        return failure(503, 'unavailable')
      }
      if (this.receiptStatus === 'failed') {
        return {
          status: 200,
          json: {
            operation_id,
            status: 'failed',
            error: failure(409, 'last_admin').json,
          },
        }
      }
      if (this.receiptStatus === 'processing') {
        return { status: 200, json: { operation_id, status: 'processing' } }
      }
      return {
        status: 200,
        json: {
          operation_id,
          status: 'completed',
          resource_id: 'member-one',
          audit_event_id: 'event-one',
          ...(this.receiptDelivery ? { delivery_status: this.receiptDelivery } : {}),
        },
      }
    }
    return undefined
  }

  private organizationReply(key: string, request: Request, path: string, url: URL): Reply {
    if (!this.signedIn) {
      return failure(401, 'unauthenticated')
    }
    if (this.selected !== 'org-first' || !this.modules.includes('organization-management')) {
      return failure(404, 'not_found')
    }
    if (
      /^\/organizations\/[^/]+\/members\/[^/]+$/.test(path) &&
      !path.startsWith(`${orgPath}/members/`)
    ) {
      return failure(404, 'not_found')
    }
    if (
      (path.endsWith('/dashboard/metrics') || path.endsWith('/dashboard/insights')) &&
      path !== `${orgPath}/dashboard/metrics` &&
      path !== `${orgPath}/dashboard/insights`
    ) {
      return failure(404, 'not_found')
    }
    if (
      (path === `${orgPath}/dashboard/metrics` ||
        path === `${orgPath}/dashboard/insights` ||
        path === `${orgPath}/workbench`) &&
      !this.modules.includes('resources')
    ) {
      return failure(404, 'not_found')
    }
    const permission = path.endsWith('/invitations')
      ? 'organization.invitations.create'
      : path.endsWith('/audit-events') ||
          path.endsWith('/dashboard/metrics') ||
          path.endsWith('/dashboard/insights')
        ? 'organization.audit.read'
        : path.endsWith('/roles') && path.includes('/members/')
          ? request.method() === 'PUT'
            ? 'organization.members.roles.write'
            : 'organization.members.roles.read'
          : path.endsWith('/workbench')
            ? undefined
            : path.endsWith('/roles')
              ? 'organization.roles.read'
              : 'organization.members.read'
    if (permission && !this.permissions.includes(permission)) {
      return failure(403, 'permission_denied')
    }
    if (request.method() === 'GET' && this.readFailure?.path === path) {
      if (this.readFailure.status === 401) {
        this.signedIn = false
      }
      if (this.readFailure.status === 403) {
        this.permissions = []
      }
      return failure(this.readFailure.status, this.readFailure.code)
    }
    if (request.method() !== 'GET') {
      return this.write(request)
    }
    return this.organizationRead(key, path, url)
  }

  private organizationRead(key: string, path: string, url: URL): Reply {
    this.reads.push(`${path}${url.search}`)
    if (path === `${orgPath}/dashboard/metrics`) {
      return dashboardMetrics(url, 'organization')
    }
    if (path === `${orgPath}/dashboard/insights`) {
      return dashboardInsights(
        url,
        'organization',
        this.insightsSample,
        this.insightsObservedOffset,
      )
    }
    if (path === `${orgPath}/workbench`) {
      return {
        status: 200,
        json: {
          scope: 'organization',
          organization_id: 'org-first',
          welcome_message: '',
          announcement_limit: 5,
          show_activity: false,
          counts: {},
          announcements: [],
          recent_activity: [],
        },
      }
    }
    if (path === `${orgPath}/members`) {
      return { status: 200, json: paginate(visibleMembers(this.largeLists), url) }
    }
    if (
      path.startsWith(`${orgPath}/members/`) &&
      !path.slice(`${orgPath}/members/`.length).includes('/')
    ) {
      const id = decodeURIComponent(path.slice(`${orgPath}/members/`.length))
      const member = visibleMembers(this.largeLists).find((item) => item.id === id)
      return member && !url.search
        ? { status: 200, json: member }
        : failure(member ? 400 : 404, member ? 'validation_failed' : 'not_found')
    }
    if (path === `${orgPath}/roles`) {
      const items = this.largeLists
        ? [
            memberRole,
            adminRole,
            ...Array.from({ length: 19 }, (_, i) => ({
              ...memberRole,
              id: `role-extra-${i}`,
              name: `Extra role ${i}`,
              grantable: false,
              removable: false,
            })),
          ]
        : [memberRole, adminRole]
      return { status: 200, json: paginate(items, url) }
    }
    if (path === memberPath || path === `${orgPath}/members/member-two/roles`) {
      return {
        status: 200,
        json: this.roles(path === memberPath ? 'member-one' : 'member-two'),
        headers: { ETag: this.version },
      }
    }
    if (path === `${orgPath}/audit-events`) {
      const operation_id = this.writes.at(-1)?.key ?? 'operation-1234567890123'
      const event = {
        id: 'event-one',
        organization_id: 'org-first',
        actor_id: 'user-one',
        action: 'member.roles.replace',
        target_type: 'member',
        target_id: 'member-one',
        result: 'success',
        occurred_at: '2026-12-26T12:00:00Z',
        request_id: 'request-one',
        operation_id,
        role_change: { before: [memberRole.id], after: [memberRole.id, adminRole.id] },
      }
      const events = this.largeLists
        ? [
            event,
            ...Array.from({ length: 20 }, (_, i) => ({
              ...event,
              id: `event-${i + 2}`,
              operation_id: `operation-extra-${String(i).padStart(4, '0')}`,
            })),
          ]
        : [event]
      const filtered = events.filter(
        (item) =>
          (!url.searchParams.has('operation_id') ||
            item.operation_id === url.searchParams.get('operation_id')) &&
          (!url.searchParams.has('target_id') ||
            item.target_id === url.searchParams.get('target_id')) &&
          (!url.searchParams.has('action') || item.action === url.searchParams.get('action')) &&
          (!url.searchParams.has('result') || item.result === url.searchParams.get('result')),
      )
      return {
        status: 200,
        json: paginate(filtered, url),
      }
    }
    this.unexpected.push(key)
    return failure(404, 'not_found')
  }
}
