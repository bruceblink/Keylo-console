import { describe, expect, it } from 'vitest'

import { dereference, located, request, scenario, spec, specification } from './openapi-pairing'
import { workspaceTabPaths } from './workspace-tabs-contracts'

describe.skipIf(!specification)('个人工作区页面标签接口配对', () => {
  it('允许保存的静态路径与管理台路由一致', () => {
    const tabs = spec().components.schemas.MyWorkspaceTabs.properties!.tabs!
    const path = tabs.items!.properties!.path!
    expect(path.enum?.toSorted()).toEqual([...workspaceTabPaths].toSorted())
  })

  it('仅使用当前会话并要求强版本和操作 ID', () => {
    for (const id of ['getMyWorkspaceTabs', 'replaceMyWorkspaceTabs']) {
      const { path, operation } = located(id)
      expect(path).toBe('/account/workspace-tabs')
      expect(operation['x-access-scope']).toBe('session')
      const response = dereference(operation.responses['200']!)
      expect(response.headers?.ETag.required).toBe(true)
      expect(response.headers?.['Cache-Control'].schema).toMatchObject({ const: 'no-store' })
    }
    const { operation } = located('replaceMyWorkspaceTabs')
    const headers = operation.parameters?.map(dereference).map((p) => p.name)
    expect(headers).toEqual(expect.arrayContaining(['Origin', 'If-Match', 'Idempotency-Key']))
    expect(headers).not.toContain('X-Step-Up-Proof')
    expect(operation.security).toEqual([{ sessionCookie: [], csrfToken: [] }])
    for (const status of ['400', '401', '403', '409', '410', '412', '428', '429', '503']) {
      expect(operation.responses[status]).toBeDefined()
    }
  })

  it('客户端按规格读取和替换个人页面标签', async () => {
    const etag = `"${'a'.repeat(64)}"`
    const next = `"${'b'.repeat(64)}"`
    const tabs = request<{ tabs: { path: string; pinned: boolean }[] }>('replaceMyWorkspaceTabs')
    const operation = 'operation-1234567890'
    const { client, verifyCalls } = scenario([
      { id: 'getBootstrap', status: 200 },
      {
        id: 'getMyWorkspaceTabs',
        status: 200,
        responseHeaders: { ETag: etag },
        json: { tabs: [] },
      },
      {
        id: 'replaceMyWorkspaceTabs',
        status: 200,
        headers: { 'If-Match': etag, 'Idempotency-Key': operation },
        responseHeaders: { ETag: next },
        json: tabs,
      },
    ])
    await client.bootstrap()
    await expect(client.getWorkspaceTabs()).resolves.toEqual({ data: { tabs: [] }, etag })
    await expect(client.replaceWorkspaceTabs(tabs, etag, operation)).resolves.toEqual({
      data: tabs,
      etag: next,
    })
    verifyCalls()
  })
})
