import { type Page, type Request, type Route } from '@playwright/test'

export type Reply = { status: number; json: unknown; headers?: Record<string, string> }
type Handler = (request: Request) => Reply | undefined

const first = { id: 'org-first', name: 'First organization' }
const second = { id: 'org-second', name: 'Second organization' }
const permission = 'organization.members.roles.write'

export function failure(status: number, code: string, extra: Record<string, unknown> = {}): Reply {
  return {
    status,
    json: { code, message: 'INTERNAL_DATABASE_DETAIL', request_id: 'test-request', ...extra },
    ...(status === 429 ? { headers: { 'Retry-After': '2' } } : {}),
  }
}

// 模拟统一接口的响应。所有未列出的 API 请求都会使测试失败。
export class ContractServer {
  installation: 'ready' | 'setup_required' | 'unavailable' = 'ready'
  mode: 'standalone-admin' | 'standalone-iam' | 'saas-platform' | 'standalone-pki' =
    'standalone-admin'
  publicUrl: string | null = null
  mfaAvailable = true
  mfaRequired = false
  signedIn = false
  selected: string | undefined = first.id
  calls: string[] = []
  unexpected: string[] = []
  displayName: string | null = null
  profileVersion = 1
  workspaceTabs: { path: string; pinned: boolean }[] = []
  workspaceVersion = 1
  private handlers = new Map<string, Handler>()

  override(method: string, path: string, handler: Handler) {
    this.handlers.set(`${method} /api/v1${path}`, handler)
  }

  session() {
    const permissions: string[] = this.selected === first.id ? [permission] : []
    const platformPermissions: string[] = []
    return {
      user: {
        id: 'user-one',
        name: 'Test administrator',
        ...(this.displayName === null ? {} : { display_name: this.displayName }),
      },
      organizations: [first, second],
      active_organization_id: this.selected,
      permissions,
      platform_permissions: platformPermissions,
      csrf_token: 'session-csrf',
    }
  }

  bootstrap() {
    return {
      installation: this.installation,
      mode: this.mode,
      site_name: 'Keylo',
      public_url: this.publicUrl,
      mfa_setup_available: this.mfaAvailable,
      mfa_setup_required: this.mfaRequired,
      modules: ['organization-management'],
      login_methods: ['password'],
      api_version: '1',
      csrf_token: 'bootstrap-csrf',
    }
  }

  async attach(page: Page, baseURL: string | undefined) {
    if (!baseURL) {
      throw new Error('缺少本机测试站点')
    }
    const origin = new URL(baseURL).origin
    // 在独立浏览器上下文中拦截请求，模拟请求不会到达运行中的服务。
    await page.context().route('**/*', async (route) => {
      const request = route.request()
      const url = new URL(request.url())
      if (url.origin !== origin) {
        this.unexpected.push('unexpected external request')
        await route.abort()
      } else if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
        await this.respond(route)
      } else if (['fetch', 'xhr', 'eventsource'].includes(request.resourceType())) {
        this.unexpected.push(`${request.method()} ${url.pathname}`)
        await route.abort()
      } else {
        await route.continue()
      }
    })
  }

  private async respond(route: Route) {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const key = `${request.method()} ${path}`
    this.calls.push(key)
    if (!path.startsWith('/api/v1/')) {
      this.unexpected.push(key)
      await route.abort()
      return
    }
    if (request.method() !== 'GET' && !request.headers()['x-csrf-token']) {
      this.unexpected.push(`${key} missing CSRF`)
      await route.abort()
      return
    }
    const handler = this.handlers.get(key)
    const reply = handler ? handler(request) : this.defaultReply(key, request)
    // 未响应的请求用于验证客户端超时。客户端取消后浏览器会关闭请求。
    if (reply) {
      await route.fulfill(reply)
    }
  }

  protected defaultReply(key: string, request: Request): Reply {
    switch (key) {
      case 'GET /api/v1/bootstrap':
        return { status: 200, json: this.bootstrap() }
      case 'POST /api/v1/installation':
        this.installation = 'ready'
        return {
          status: 201,
          json: {
            organization_id: first.id,
            administrator_id: 'user-one',
            ...((request.postDataJSON() as { totp?: unknown }).totp
              ? { recovery_codes: syntheticRecoveryCodes }
              : {}),
          },
        }
      case 'GET /api/v1/account/totp/recovery-codes':
        return { status: 200, json: { remaining: 10 } }
      case 'GET /api/v1/session':
        return this.signedIn
          ? { status: 200, json: this.session() }
          : failure(401, 'unauthenticated')
      case 'GET /api/v1/account/profile':
      case 'PUT /api/v1/account/profile':
        return this.profileReply(request)
      case 'GET /api/v1/account/workspace-tabs':
      case 'PUT /api/v1/account/workspace-tabs':
        return this.workspaceReply(request)
      case 'POST /api/v1/session':
        this.signedIn = true
        return { status: 200, json: this.session() }
      case 'PUT /api/v1/session/organization': {
        const id = (request.postDataJSON() as { organization_id: string }).organization_id
        if (![first.id, second.id].includes(id)) {
          return failure(403, 'permission_denied')
        }
        this.selected = id
        return { status: 200, json: this.session() }
      }
      case 'DELETE /api/v1/session':
        this.signedIn = false
        return { status: 204, json: null }
      default:
        this.unexpected.push(key)
        return failure(404, 'not_found')
    }
  }

  private profileReply(request: Request): Reply {
    if (!this.signedIn) {
      return failure(401, 'unauthenticated')
    }
    const tag = () => `"${this.profileVersion.toString(16).padStart(64, '0')}"`
    if (request.method() === 'PUT') {
      if (request.headers()['if-match'] !== tag()) {
        return failure(412, 'version_conflict')
      }
      const { display_name } = request.postDataJSON() as { display_name: string | null }
      if (display_name !== this.displayName) {
        this.displayName = display_name
        this.profileVersion++
      }
      return { status: 200, json: { user_id: 'user-one' }, headers: { ETag: tag() } }
    }
    return {
      status: 200,
      headers: { ETag: tag(), 'Cache-Control': 'no-store' },
      json: {
        user_id: 'user-one',
        username: 'Test administrator',
        display_name: this.displayName,
        email_verified: true,
        totp_enabled: false,
        passkey_enabled: false,
        created_at: '2026-12-27T00:00:00Z',
      },
    }
  }

  private workspaceReply(request: Request): Reply {
    if (!this.signedIn) {
      return failure(401, 'unauthenticated')
    }
    const tag = () => `"${this.workspaceVersion.toString(16).padStart(64, '0')}"`
    if (request.method() === 'PUT') {
      if (request.headers()['if-match'] !== tag()) {
        return failure(412, 'version_conflict')
      }
      const { tabs } = request.postDataJSON() as { tabs: { path: string; pinned: boolean }[] }
      if (JSON.stringify(tabs) !== JSON.stringify(this.workspaceTabs)) {
        this.workspaceTabs = tabs
        this.workspaceVersion++
      }
    }
    return {
      status: 200,
      json: { tabs: this.workspaceTabs },
      headers: { ETag: tag(), 'Cache-Control': 'no-store' },
    }
  }
}
export const syntheticRecoveryCodes = Array.from(
  { length: 10 },
  (_, index) => `${index.toString(16).padStart(8, '0')}-00000000-00000000-00000000`,
)
