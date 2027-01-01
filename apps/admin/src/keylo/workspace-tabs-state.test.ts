import { describe, expect, it } from 'vitest'

import { workspaceTabsSchema } from './workspace-tabs-contracts'
import {
  closeWorkspaceTab,
  mergeWorkspaceTabs,
  pinWorkspaceTab,
  visibleWorkspaceTabs,
  visitWorkspaceTab,
} from './workspace-tabs-state'

const account = { path: '/setup/account', pinned: true }
const inbox = { path: '/inbox', pinned: false }
const hidden = { path: '/organization/roles', pinned: true }
const canOpen = (path: string) => path !== hidden.path

describe('个人工作区页签', () => {
  it('拒绝未知、重复和包含查询或片段的路径', () => {
    expect(workspaceTabsSchema.safeParse({ tabs: [account, inbox] }).success).toBe(true)
    for (const path of [
      '/inbox?token=secret',
      '/inbox#fragment',
      '//example.test',
      '/dashboard',
      '/setup/admin',
    ]) {
      expect(workspaceTabsSchema.safeParse({ tabs: [{ path, pinned: false }] }).success).toBe(false)
    }
    expect(workspaceTabsSchema.safeParse({ tabs: [account, account] }).success).toBe(false)
  })

  it('固定页签须取消固定后才能关闭', () => {
    expect(closeWorkspaceTab([account, inbox], account.path)).toEqual([account, inbox])
    const unpinned = pinWorkspaceTab([account, inbox], account.path)
    expect(closeWorkspaceTab(unpinned, account.path)).toEqual([inbox])
  })

  it('切换组织时隐藏不可访问的路径并保留其已保存偏好', () => {
    const stored = [account, hidden, inbox]
    expect(visibleWorkspaceTabs(stored, canOpen)).toEqual([account, inbox])
    const changed = [{ ...inbox, pinned: true }]
    const merged = mergeWorkspaceTabs(stored, changed, canOpen)
    expect(merged).toEqual([changed[0], hidden])
    expect(visibleWorkspaceTabs(merged, () => true)).toEqual(merged)
  })

  it('达到可用容量时只移除最早未固定的可见页签', () => {
    expect(visitWorkspaceTab([account, inbox], '/inbox/announcements', 2)).toEqual([
      account,
      { path: '/inbox/announcements', pinned: false },
    ])
    expect(visitWorkspaceTab([account], '/inbox', 1)).toEqual([account])
    expect(visitWorkspaceTab([], '/inbox', 0)).toEqual([])
  })
})
