import { m } from '@/paraglide/messages.js'
import {
  Bell,
  BookOpen,
  ClipboardCheck,
  ClipboardList,
  ShieldCheck,
  Settings2,
  Megaphone,
  type LucideIcon,
} from 'lucide-react'

import { resourcesEnabled } from './business-access'
import {
  consoleRoutes,
  getConsoleAccess,
  isConsolePath,
  type ConsoleGroup,
  type ConsolePath,
} from './console-routes'
import { type Bootstrap, type Session } from './contracts'

type WorkspacePath = ConsolePath | '/inbox' | '/inbox/announcements'

// 每个工作区保留独立页面地址。顺序决定侧栏入口的首个可访问页面。
const workspaces = [
  {
    section: 'workspace',
    title: m.keylo_inbox_title,
    icon: Bell,
    paths: ['/inbox', '/inbox/announcements'],
  },
  {
    section: 'system',
    title: m.keylo_dictionaries_page,
    icon: BookOpen,
    paths: ['/dictionaries', '/dictionaries/jobs', '/dictionaries/platform'],
    scoped: true,
  },
  {
    section: 'security',
    title: m.keylo_approval_page,
    icon: ClipboardCheck,
    paths: ['/organization/approvals', '/organization/approvals/workflow'],
  },
  {
    section: 'system',
    title: m.keylo_parameters_page,
    icon: Settings2,
    paths: ['/parameters', '/parameters/platform'],
    scoped: true,
  },
  {
    section: 'system',
    title: m.keylo_announcements_page,
    icon: Megaphone,
    paths: ['/announcement-management', '/announcement-management/platform'],
    scoped: true,
  },
  {
    section: 'security',
    title: m.keylo_navigation_audit,
    icon: ClipboardList,
    paths: ['/audit', '/audit/platform'],
    scoped: true,
  },
  {
    section: 'platform',
    title: m.keylo_navigation_certificates,
    icon: ShieldCheck,
    paths: [
      '/platform/certificates',
      '/platform/certificates/trust-domains',
      '/platform/certificates/profiles',
      '/platform/certificates/workload-identities',
    ],
  },
] as const satisfies readonly {
  section: ConsoleGroup | 'workspace'
  title: () => string
  icon: LucideIcon
  paths: readonly WorkspacePath[]
  scoped?: boolean
}[]

export type ConsoleWorkspace = (typeof workspaces)[number]

export function workspaceForPath(path: string) {
  return workspaces.find((workspace) => (workspace.paths as readonly string[]).includes(path))
}

/** 与页面授权使用相同规则。权限变化或会话不确定时立即移除入口。 */
export function accessibleWorkspacePaths(
  workspace: ConsoleWorkspace,
  bootstrap: Bootstrap | undefined,
  session: Session | undefined,
  deniedPaths: readonly string[],
) {
  return (workspace.paths as readonly WorkspacePath[]).filter((path) => {
    if (!session || deniedPaths.includes(path)) {
      return false
    }
    if (path === '/inbox' || path === '/inbox/announcements') {
      return resourcesEnabled(bootstrap)
    }
    return isConsolePath(path) && getConsoleAccess(bootstrap, session, path) === 'allowed'
  })
}

export function workspacePageTitle(path: string) {
  const workspace = workspaceForPath(path)
  if (workspace && 'scoped' in workspace && isConsolePath(path)) {
    const scope =
      consoleRoutes[path].scope === 'organization'
        ? m.keylo_current_org()
        : m.keylo_scope_platform()
    const title = path === '/dictionaries/jobs' ? consoleRoutes[path].title() : workspace.title()
    return m.keylo_navigation_scoped_page({ scope, title })
  }
  if (path === '/inbox/announcements') {
    return m.keylo_navigation_published()
  }
  if (isConsolePath(path)) {
    return consoleRoutes[path].title()
  }
  if (path === '/inbox') {
    return m.keylo_inbox_title()
  }
  if (path === '/setup/account') {
    return m.keylo_account()
  }
  return m.keylo_admin()
}

/** 范围已由工作区名称说明，子页只显示范围或任务名称。 */
export function workspaceLinkLabel(path: string) {
  const workspace = workspaceForPath(path)
  if (workspace && 'scoped' in workspace && isConsolePath(path)) {
    if (path === '/dictionaries/jobs') {
      return consoleRoutes[path].title()
    }
    return consoleRoutes[path].scope === 'organization'
      ? m.keylo_current_org()
      : m.keylo_scope_platform()
  }
  return workspacePageTitle(path)
}

/** 按路由顺序生成侧栏入口。组合入口只出现一次。 */
export function navigationWorkspaces(section: ConsoleGroup | 'workspace') {
  if (section === 'workspace') {
    return [workspaces[0]]
  }
  const entries: {
    title: () => string
    icon: LucideIcon
    paths: readonly WorkspacePath[]
    workspace?: ConsoleWorkspace
  }[] = []
  for (const path of Object.keys(consoleRoutes) as ConsolePath[]) {
    const workspace = workspaceForPath(path)
    if (workspace) {
      if (workspace.section !== section || entries.some((entry) => entry.workspace === workspace)) {
        continue
      }
      entries.push({ ...workspace, workspace })
    } else if (consoleRoutes[path].group === section) {
      entries.push({ ...consoleRoutes[path], paths: [path] })
    }
  }
  return entries
}
