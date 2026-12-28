import { type Request } from '@playwright/test'

import { type Reply } from './contract-server'
import { OrgContractServer, orgPath } from './org-contract-server'

type Dictionary = {
  code: string
  name: string
  enabled: boolean
  is_public: boolean
  items: { value: string; label: string; enabled: boolean; is_public: boolean }[]
}

function makeDictionary(
  code: string,
  name: string,
  enabled: boolean,
  isPublic: boolean,
): Dictionary {
  return { code, name, enabled, is_public: isPublic, items: [] }
}

/** 固定的字典目录响应，用于验收筛选参数和筛选后的分页。 */
export class DictionariesContractServer extends OrgContractServer {
  failNextList = false
  queries: URLSearchParams[] = []
  responses: { items: Dictionary[]; total: number }[] = []
  dictionaries: Dictionary[] = [
    makeDictionary('ticket_type', '工单类型', true, false),
    makeDictionary('ticket_status', '工单状态', true, true),
    makeDictionary('region', '地区', false, true),
    makeDictionary('category', '分类', false, false),
    ...Array.from({ length: 20 }, (_, index) =>
      makeDictionary(
        `other_${index + 1}`,
        `其他字典 ${index + 1}`,
        index % 2 === 0,
        index % 3 === 0,
      ),
    ),
  ]

  constructor() {
    super()
    this.modules = ['organization-management', 'resources']
    this.permissions = ['organization.dictionaries.read']
    this.override('GET', `${orgPath}/dictionaries`, (request) => this.list(request))
  }

  private list(request: Request): Reply {
    if (!this.signedIn) {
      return { status: 401, json: { code: 'unauthenticated', message: '', request_id: 'test' } }
    }
    const query = new URL(request.url()).searchParams
    this.queries.push(new URLSearchParams(query))
    if (this.failNextList) {
      this.failNextList = false
      return {
        status: 503,
        json: { code: 'unavailable', message: '服务暂不可用', request_id: 'test' },
      }
    }
    const page = Number(query.get('page') ?? 1)
    const pageSize = Number(query.get('page_size') ?? 20)
    const keyword = query.get('q')?.trim().toLowerCase()
    const enabled = query.get('enabled')
    const isPublic = query.get('is_public')
    const filtered = this.dictionaries.filter(
      (dictionary) =>
        (!keyword ||
          dictionary.code.toLowerCase().includes(keyword) ||
          dictionary.name.toLowerCase().includes(keyword)) &&
        (enabled === null || String(dictionary.enabled) === enabled) &&
        (isPublic === null || String(dictionary.is_public) === isPublic),
    )
    const items = filtered.slice((page - 1) * pageSize, page * pageSize)
    this.responses.push({ items, total: filtered.length })
    return {
      status: 200,
      json: {
        items,
        pagination: {
          page,
          page_size: pageSize,
          total: filtered.length,
          total_pages: Math.ceil(filtered.length / pageSize),
        },
      },
    }
  }
}
