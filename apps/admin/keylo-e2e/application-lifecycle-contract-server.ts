import type { Request } from '@playwright/test'

import type {
  ApplicationCreate,
  ApplicationDetail,
  ApplicationIntent,
  ApplicationUpdate,
} from '../src/keylo/organization-application-contracts'
import { failure, type Reply } from './contract-server'
import { orgPath, type OrgContractServer } from './org-contract-server'

const path = `${orgPath}/applications`

export class ApplicationLifecycleContract {
  items: ApplicationDetail[] = []
  writes: { method: string; key: string; match?: string; proof?: string; body: unknown }[] = []
  nextFailure?: { status: number; code: string }
  private version = 1

  constructor(private api: OrgContractServer) {
    api.permissions = ['organization.applications.read', 'organization.applications.write']
    api.modules.push('resources')
    api.override('GET', path, () => this.list())
    api.override('POST', path, (request) => this.write(request))
  }

  private tag() {
    return `"${this.version.toString(16).padStart(64, '0')}"`
  }

  add(input: ApplicationCreate) {
    const item: ApplicationDetail = {
      ...input,
      description: input.description ?? null,
      contact_email: input.contact_email ?? null,
      api_base_url: input.api_base_url ?? null,
      id: `app-${this.items.length + 1}`,
      status: 'active',
    }
    this.items.push(item)
    this.version++
    const itemPath = `${path}/${item.id}`
    this.api.override('GET', itemPath, () =>
      this.allowed()
        ? {
            status: 200,
            json: item,
            headers: { ETag: this.tag() },
          }
        : failure(403, 'permission_denied'),
    )
    this.api.override('PUT', itemPath, (request) => this.write(request, item))
    this.api.override('PUT', `${itemPath}/status`, (request) => this.write(request, item, true))
    return item
  }

  private allowed() {
    return (
      this.api.permissions.includes('organization.applications.read') &&
      this.api.permissions.includes('organization.applications.write')
    )
  }

  private list(): Reply {
    const items = this.items.map(({ id, name, slug, kind, status }) => ({
      id,
      name,
      slug,
      kind,
      status,
    }))
    return {
      status: 200,
      json: {
        items,
        pagination: {
          page: 1,
          page_size: 20,
          total: items.length,
          total_pages: items.length ? 1 : 0,
        },
      },
    }
  }

  private write(request: Request, item?: ApplicationDetail, status = false): Reply {
    const headers = request.headers()
    const body: unknown = request.postDataJSON()
    const entry = {
      method: request.method(),
      key: headers['idempotency-key'] ?? '',
      match: headers['if-match'],
      proof: headers['x-step-up-proof'],
      body,
    }
    this.writes.push(entry)
    if (!entry.key || (item && !entry.match)) {
      this.api.unexpected.push('应用写入缺少操作 ID 或版本')
    }
    if (!this.allowed()) {
      return failure(403, 'permission_denied')
    }
    if (this.api.stepUp && !entry.proof) {
      return failure(428, 'step_up_required', { verification_id: 'verify-org' })
    }
    if (this.nextFailure) {
      const fail = this.nextFailure
      this.nextFailure = undefined
      if (fail.status === 412) {
        this.version++
      }
      return failure(fail.status, fail.code)
    }
    if (item && entry.match !== this.tag()) {
      return failure(412, 'version_conflict')
    }
    if (
      !item &&
      this.items.some((existing) => existing.slug === (body as ApplicationCreate).slug)
    ) {
      return failure(409, 'conflict')
    }
    if (item) {
      Object.assign(
        item,
        status
          ? { status: (body as { status: ApplicationIntent }).status }
          : (body as ApplicationUpdate),
      )
      this.version++
    } else {
      item = this.add(body as ApplicationCreate)
    }
    return {
      status: request.method() === 'POST' ? 201 : 200,
      json: item,
      headers: { ETag: this.tag() },
    }
  }
}
