import { m } from '@/paraglide/messages.js'

import { currentBusinessScope, resourcesEnabled } from './business-access'
import { consoleRoutes, getConsoleAccess, type ConsolePath } from './console-routes'
import { PageLink } from './navigation'
import { useKeylo } from './store'

type Context = 'inbox' | 'published' | 'approvals' | 'workflow'

/** 只显示当前会话可以进入的公告业务页面。 */
export function InboxRelatedLinks({ context }: { context: Context }) {
  const { bootstrap, session, deniedPaths, transitioning, logoutUncertain, organizationUncertain } =
    useKeylo()
  if (
    !session ||
    !resourcesEnabled(bootstrap) ||
    transitioning ||
    logoutUncertain ||
    organizationUncertain
  ) {
    return null
  }
  const scope = currentBusinessScope(session)
  const management: ConsolePath =
    scope.type === 'organization' ? '/announcement-management' : '/announcement-management/platform'
  const candidates: ConsolePath[] = [
    management,
    '/organization/approvals',
    '/organization/approvals/workflow',
  ]
  if (context === 'inbox' && scope.type === 'organization') {
    candidates.push('/announcement-management/platform')
  }
  const current =
    context === 'approvals'
      ? '/organization/approvals'
      : context === 'workflow'
        ? '/organization/approvals/workflow'
        : undefined
  const links = candidates.filter(
    (path) =>
      path !== current &&
      !deniedPaths.includes(path) &&
      getConsoleAccess(bootstrap, session, path) === 'allowed',
  )
  const published = context !== 'published' && !deniedPaths.includes('/inbox/announcements')
  if (!links.length && !published) {
    return null
  }
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      {published && (
        <PageLink href="/inbox/announcements" className="text-primary underline underline-offset-4">
          {m.keylo_published_page()}
        </PageLink>
      )}
      {links.map((path) => (
        <PageLink key={path} href={path} className="text-primary underline underline-offset-4">
          {consoleRoutes[path].title()}
          {path === '/announcement-management/platform' && ` · ${m.keylo_scope_platform()}`}
        </PageLink>
      ))}
    </div>
  )
}
