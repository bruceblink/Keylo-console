import {
  inputValue,
  requireValue,
  segment,
  strongEtag,
  writeHeaders,
} from './business-client-support'
import {
  inboxDetailSchema,
  inboxPageSchema,
  inboxQuerySchema,
  inboxResultSchema,
  inboxStateSchema,
  type InboxQuery,
  type InboxState,
} from './inbox-contracts'
import { WorkspaceTabsClient } from './workspace-tabs-client'

const messagesPath = '/inbox/messages'

function queryString(params: InboxQuery) {
  const values = inputValue(inboxQuerySchema, params)
  const query = new URLSearchParams()
  for (const key of ['page', 'page_size', 'q', 'status', 'scope', 'starred'] as const) {
    const value = values[key]
    if (value !== undefined) {
      query.set(key, String(value))
    }
  }
  return `?${query}`
}

/** 消息 ID 为当前账号的收件记录 ID，响应须与请求目标一致。 */
export abstract class InboxClient extends WorkspaceTabsClient {
  async listInboxMessages(params: InboxQuery, signal?: AbortSignal) {
    const { data } = await this.request(
      messagesPath + queryString(params),
      inboxPageSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    return data
  }

  async getInboxMessage(id: string, signal?: AbortSignal) {
    const { data, headers } = await this.request(
      `${messagesPath}/${segment(id)}`,
      inboxDetailSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    requireValue(data.id === id)
    return { data, etag: strongEtag(headers) }
  }

  async replaceInboxMessageState(id: string, input: InboxState, etag: string, operation: string) {
    const body = inputValue(inboxStateSchema, input)
    const { data, headers } = await this.request(
      `${messagesPath}/${segment(id)}/state`,
      inboxResultSchema,
      'PUT',
      body,
      45000,
      [200],
      { headers: writeHeaders(operation, undefined, etag) },
    )
    requireValue(
      data.id === id && Boolean(data.read_at) === body.read && data.starred === body.starred,
    )
    return { data, etag: strongEtag(headers) }
  }
}
