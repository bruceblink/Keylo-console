import { type Request } from '@playwright/test'

import { failure } from './contract-server'
import { OrgContractServer } from './org-contract-server'

const etag = (version: number) => `"${version.toString(16).padStart(64, '0')}"`
const message = {
  id: 'receipt-1',
  scope: 'organization',
  title: '测试公告',
  published_at: '2026-12-27T12:00:00Z',
  read_at: null as string | null,
  starred: false,
}

/** 用固定响应检查页面请求、错误处理和回执查询。 */
export class InboxContractServer extends OrgContractServer {
  queries: URLSearchParams[] = []
  writesToInbox: { key?: string; match?: string; body: unknown }[] = []
  receipts: string[] = []
  conflict = false
  uncertain = false
  private inboxVersion = 1
  private current = { ...message }

  constructor() {
    super()
    this.modules = ['resources', 'organization-management']
    this.override('GET', '/inbox/messages', (request) => {
      if (!this.signedIn) {
        return failure(401, 'unauthenticated')
      }
      const query = new URL(request.url()).searchParams
      this.queries.push(new URLSearchParams(query))
      const page = Number(query.get('page') ?? 1)
      const messages = [
        this.current,
        ...Array.from({ length: 20 }, (_, i) => ({
          ...message,
          id: `receipt-${i + 2}`,
          title: `其他公告 ${i + 1}`,
        })),
      ]
      const visible = messages.filter(
        (item) =>
          (!query.get('q') || item.title.includes(query.get('q')!)) &&
          (!query.get('status') || (query.get('status') === 'read') === Boolean(item.read_at)) &&
          (!query.get('scope') || query.get('scope') === item.scope) &&
          (!query.has('starred') || (query.get('starred') === 'true') === item.starred),
      )
      const total = visible.length
      return {
        status: 200,
        json: {
          items: visible.slice((page - 1) * 20, page * 20),
          pagination: { page, page_size: 20, total, total_pages: Math.ceil(total / 20) },
          unread_count: messages.filter((item) => !item.read_at).length,
        },
      }
    })
    this.override('GET', '/inbox/messages/receipt-1', () => ({
      status: 200,
      json: { ...this.current, body: '测试正文' },
      headers: { ETag: etag(this.inboxVersion) },
    }))
    this.override('PUT', '/inbox/messages/receipt-1/state', (request) => this.writeInbox(request))
  }

  private writeInbox(request: Request) {
    const headers = request.headers()
    const key = headers['idempotency-key']
    const body = request.postDataJSON() as { read: boolean; starred: boolean }
    this.writesToInbox.push({ key, match: headers['if-match'], body })
    if (this.conflict) {
      this.conflict = false
      this.inboxVersion++
      return failure(412, 'version_conflict')
    }
    if (!key || headers['if-match'] !== etag(this.inboxVersion)) {
      return failure(412, 'version_conflict')
    }
    this.current = {
      ...this.current,
      read_at: body.read ? '2026-12-27T13:00:00Z' : null,
      starred: body.starred,
    }
    this.inboxVersion++
    if (this.uncertain) {
      this.uncertain = false
      this.override('GET', `/operations/${key}`, () => {
        this.receipts.push(key)
        return this.receipts.length === 1
          ? failure(404, 'not_found')
          : {
              status: 200,
              json: {
                operation_id: key,
                status: 'completed',
                resource_id: message.id,
                audit_event_id: 'event-1',
              },
            }
      })
      return failure(503, 'unavailable')
    }
    return {
      status: 200,
      json: { id: message.id, read_at: this.current.read_at, starred: this.current.starred },
      headers: { ETag: etag(this.inboxVersion) },
    }
  }
}
