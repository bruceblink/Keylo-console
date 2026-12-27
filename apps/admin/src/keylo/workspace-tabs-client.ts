import { inputValue, strongEtag, writeHeaders } from './business-client-support'
import { ProfileClient } from './profile-client'
import { workspaceTabsSchema, type WorkspaceTabs } from './workspace-tabs-contracts'

export abstract class WorkspaceTabsClient extends ProfileClient {
  async getWorkspaceTabs(signal?: AbortSignal) {
    const { data, headers } = await this.request(
      '/account/workspace-tabs',
      workspaceTabsSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    return { data, etag: strongEtag(headers) }
  }

  async replaceWorkspaceTabs(input: WorkspaceTabs, etag: string, operation: string) {
    const body = inputValue(workspaceTabsSchema, input)
    const { data, headers } = await this.request(
      '/account/workspace-tabs',
      workspaceTabsSchema,
      'PUT',
      body,
      45000,
      [200],
      { headers: writeHeaders(operation, undefined, etag) },
    )
    return { data, etag: strongEtag(headers) }
  }
}
