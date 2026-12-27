import { type Request } from '@playwright/test'

import type { Department, DepartmentInput } from '../src/keylo/department-contracts'
import { failure, type Reply } from './contract-server'
import { orgPath, type OrgContractServer } from './org-contract-server'

const path = `${orgPath}/departments`
export const departmentPermissions = [
  'organization.departments.read',
  'organization.departments.write',
]

type Write = {
  method: string
  path: string
  key: string
  match?: string
  proof?: string
  body: unknown
}
type Failure = { status: number; code: string }

export class DepartmentContract {
  items: Department[] = []
  writes: Write[] = []
  nextFailure?: Failure
  private version = 1
  private sequence = 0

  constructor(private api: OrgContractServer) {
    api.permissions = [...departmentPermissions]
    api.override('GET', path, (request) => this.list(request))
    api.override('POST', path, (request) => this.write(request))
  }

  private tag() {
    return `"${this.version.toString(16).padStart(64, '0')}"`
  }

  private view(item: Department): Department {
    return {
      ...item,
      parent_name: this.items.find((parent) => parent.id === item.parent_id)?.name ?? null,
      child_count: this.items.filter((child) => child.parent_id === item.id).length,
    }
  }

  add(input: DepartmentInput) {
    const item: Department = {
      ...input,
      id: `department-${++this.sequence}`,
      parent_name: null,
      status: 'active',
      child_count: 0,
    }
    this.items.push(item)
    this.installItem(item.id)
    this.version++
    return item
  }

  private installItem(id: string) {
    const itemPath = `${path}/${id}`
    this.api.override('GET', itemPath, () => {
      if (!this.api.permissions.includes(departmentPermissions[0]!)) {
        return failure(403, 'permission_denied')
      }
      const item = this.items.find((entry) => entry.id === id)
      return item
        ? { status: 200, json: this.view(item), headers: { ETag: this.tag() } }
        : failure(404, 'not_found')
    })
    this.api.override('PUT', itemPath, (request) => this.write(request, id))
    this.api.override('PUT', `${itemPath}/status`, (request) => this.write(request, id, true))
  }

  private list(request: Request): Reply {
    if (!this.api.permissions.includes(departmentPermissions[0]!)) {
      return failure(403, 'permission_denied')
    }
    if (this.api.readFailure?.path === `/api/v1${path}`) {
      return failure(this.api.readFailure.status, this.api.readFailure.code)
    }
    const query = new URL(request.url()).searchParams
    const q = (query.get('q') ?? '').toLowerCase()
    const status = query.get('status')
    const parent = query.get('parent_id')
    const items = this.items
      .map((item) => this.view(item))
      .filter(
        (item) =>
          (!q || `${item.code} ${item.name}`.toLowerCase().includes(q)) &&
          (!status || item.status === status) &&
          (!parent || item.parent_id === parent),
      )
      .sort((a, b) => a.sort_order - b.sort_order || a.code.localeCompare(b.code))
    const page = Number(query.get('page') ?? 1)
    const size = Number(query.get('page_size') ?? 20)
    return {
      status: 200,
      json: {
        items: items.slice((page - 1) * size, page * size),
        pagination: {
          page,
          page_size: size,
          total: items.length,
          total_pages: Math.ceil(items.length / size),
        },
      },
    }
  }

  private write(request: Request, id?: string, status = false): Reply {
    const headers = request.headers()
    const body: unknown = request.postDataJSON()
    const entry = {
      method: request.method(),
      path: new URL(request.url()).pathname,
      key: headers['idempotency-key'] ?? '',
      match: headers['if-match'],
      proof: headers['x-step-up-proof'],
      body,
    }
    this.writes.push(entry)
    if (!entry.key || (id && !entry.match)) {
      this.api.unexpected.push('部门写入缺少操作 ID 或版本')
    }
    if (
      !this.api.permissions.includes(departmentPermissions[0]!) ||
      !this.api.permissions.includes(departmentPermissions[1]!)
    ) {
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
    const current = this.items.find((item) => item.id === id)
    if (id && !current) {
      return failure(404, 'not_found')
    }
    if (id && entry.match !== this.tag()) {
      return failure(412, 'version_conflict')
    }
    if (status && current) {
      const next = (body as { status: Department['status'] }).status
      if (
        next === 'disabled' &&
        this.items.some((item) => item.parent_id === id && item.status === 'active')
      ) {
        return failure(409, 'invalid_transition')
      }
      current.status = next
      this.version++
      return { status: 200, json: this.view(current), headers: { ETag: this.tag() } }
    }
    const input = body as DepartmentInput
    if (this.items.some((item) => item.code === input.code && item.id !== id)) {
      return failure(409, 'conflict')
    }
    const item = current ?? this.add(input)
    if (current) {
      Object.assign(current, input)
      this.version++
    }
    return { status: id ? 200 : 201, json: this.view(item), headers: { ETag: this.tag() } }
  }
}
