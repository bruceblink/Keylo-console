import { homeTab, workspaceTabLimit, type WorkspaceTab } from './workspace-tabs-contracts'

/** 只恢复当前仍可访问的页面。概览由界面固定显示。 */
export function visibleWorkspaceTabs(tabs: WorkspaceTab[], canOpen: (path: string) => boolean) {
  return tabs.filter((tab) => tab.path !== homeTab && canOpen(tab.path))
}

export function visitWorkspaceTab(
  tabs: WorkspaceTab[],
  path: string,
  limit = workspaceTabLimit,
): WorkspaceTab[] {
  if (path === homeTab || tabs.some((tab) => tab.path === path)) {
    return tabs
  }
  if (tabs.length >= limit) {
    const firstUnpinned = tabs.findIndex((tab) => !tab.pinned)
    if (firstUnpinned < 0) {
      return tabs
    }
    return [...tabs.filter((_, index) => index !== firstUnpinned), { path, pinned: false }]
  }
  return [...tabs, { path, pinned: false }]
}

/** 保留当前不可访问的路径偏好，页面只显示可访问的标签。 */
export function mergeWorkspaceTabs(
  stored: WorkspaceTab[],
  visible: WorkspaceTab[],
  canOpen: (path: string) => boolean,
): WorkspaceTab[] {
  const result: WorkspaceTab[] = []
  let next = 0
  for (const tab of stored) {
    if (!canOpen(tab.path)) {
      result.push(tab)
    } else if (next < visible.length) {
      result.push(visible[next++]!)
    }
  }
  return [...result, ...visible.slice(next)]
}

export function closeWorkspaceTab(tabs: WorkspaceTab[], path: string) {
  return tabs.filter((tab) => tab.path !== path || tab.pinned)
}

export function pinWorkspaceTab(tabs: WorkspaceTab[], path: string) {
  return tabs.map((tab) => (tab.path === path ? { ...tab, pinned: !tab.pinned } : tab))
}

export function sameWorkspaceTabs(a: WorkspaceTab[], b: WorkspaceTab[]) {
  return (
    a.length === b.length &&
    a.every((tab, i) => tab.path === b[i]?.path && tab.pinned === b[i]?.pinned)
  )
}
