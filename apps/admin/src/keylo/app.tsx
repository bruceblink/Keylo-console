import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { lazy, Suspense, useEffect, useLayoutEffect, useRef } from 'react'

import { AcceptInvitationPage } from './accept-invitation'
import { AccountArea } from './account'
import { KeyloAuthFrame } from './auth-frame'
import { currentBusinessScope } from './business-access'
import { BusinessRoute } from './business-route'
import { ConsoleLayout } from './console-layout'
import { consoleRoutes, isConsolePath, type ConsolePath } from './console-routes'
import { type Session } from './contracts'
import { ErrorNotice } from './feedback'
import { navigate, PageLink, signInPath, useLocation } from './navigation'
import { OrganizationRoute } from './org-route'
import { PageLoading } from './page-loading'
import { isProtectedPath, safeReturn } from './recovery'
import { SessionCheckPage, SessionSecurityDialog, useSessionSecurity } from './session-security'
import { SetupPage } from './setup'
import { SignInPage } from './sign-in'
import { useKeylo } from './store'
import { homeTab } from './workspace-tabs-contracts'

const MembersPage = lazy(() =>
  import('./members').then((module) => ({ default: module.MembersPage })),
)
const ApplicationsPage = lazy(() =>
  import('./organization-applications').then((module) => ({ default: module.ApplicationsPage })),
)
const PlatformAccountsPage = lazy(() =>
  import('./platform-accounts').then((module) => ({ default: module.PlatformAccountsPage })),
)
const PlatformCertificatesPage = lazy(() =>
  import('./platform-certificates').then((module) => ({
    default: module.PlatformCertificatesPage,
  })),
)
const PlatformTrustDomainsPage = lazy(() =>
  import('./platform-trust-domains').then((module) => ({
    default: module.PlatformTrustDomainsPage,
  })),
)
const PlatformCertificateProfilesPage = lazy(() =>
  import('./platform-certificate-profiles').then((module) => ({
    default: module.PlatformCertificateProfilesPage,
  })),
)
const PlatformIdentitySourcesPage = lazy(() =>
  import('./platform-identity-sources').then((module) => ({
    default: module.PlatformIdentitySourcesPage,
  })),
)
const PlatformWorkloadIdentitiesPage = lazy(() =>
  import('./platform-workload-identities').then((module) => ({
    default: module.PlatformWorkloadIdentitiesPage,
  })),
)
const RolesPage = lazy(() => import('./roles').then((module) => ({ default: module.RolesPage })))
const DepartmentsPage = lazy(() =>
  import('./departments').then((module) => ({ default: module.DepartmentsPage })),
)
const AuditPage = lazy(() => import('./audit').then((module) => ({ default: module.AuditPage })))
const DictionariesPage = lazy(() =>
  import('./dictionaries').then((module) => ({ default: module.DictionariesPage })),
)
const FilesPage = lazy(() => import('./files').then((module) => ({ default: module.FilesPage })))
const DictionaryJobsPage = lazy(() =>
  import('./dictionary-jobs').then((module) => ({ default: module.DictionaryJobsPage })),
)
const ApprovalsPage = lazy(() =>
  import('./approvals').then((module) => ({ default: module.ApprovalsPage })),
)
const ApprovalWorkflowPage = lazy(() =>
  import('./approval-workflow').then((module) => ({ default: module.ApprovalWorkflowPage })),
)
const ParametersPage = lazy(() =>
  import('./parameters').then((module) => ({ default: module.ParametersPage })),
)
const AnnouncementsPage = lazy(() =>
  import('./announcements').then((module) => ({ default: module.AnnouncementsPage })),
)
const PublishedAnnouncementsPage = lazy(() =>
  import('./published-announcements').then((module) => ({
    default: module.PublishedAnnouncementsPage,
  })),
)
const InboxPage = lazy(() => import('./inbox').then((module) => ({ default: module.InboxPage })))

function EntryLoading() {
  return (
    <main className="bg-background flex min-h-svh flex-col">
      <PageLoading />
    </main>
  )
}

function AuthFailure({
  error,
  unavailable,
  mfaUnavailable,
  retry,
}: {
  error: unknown
  unavailable: boolean
  mfaUnavailable: boolean
  retry: () => void
}) {
  return (
    <main className="bg-background flex min-h-svh flex-col items-center justify-center p-6">
      <div className="grid gap-4">
        {unavailable ? (
          <p role="alert">
            {mfaUnavailable ? m.keylo_setup_mfa_unavailable() : m.keylo_unavailable()}
          </p>
        ) : (
          <ErrorNotice error={error} />
        )}
        <Button onClick={retry}>{m.keylo_retry()}</Button>
      </div>
    </main>
  )
}

const organizationPages = {
  '/organization/departments': {
    permission: 'organization.departments.read',
    title: m.keylo_departments_page,
    Page: DepartmentsPage,
  },
  '/organization/members': {
    permission: 'organization.members.read',
    title: m.keylo_members_page,
    Page: MembersPage,
  },
  '/organization/roles': {
    permission: 'organization.roles.read',
    title: m.keylo_roles_page,
    Page: RolesPage,
  },
  '/audit': {
    permission: 'organization.audit.read',
    title: m.keylo_audit_page,
    Page: AuditPage,
  },
} as const

function isOrganizationPath(path: string): path is keyof typeof organizationPages {
  return Object.hasOwn(organizationPages, path)
}

function OrganizationArea({
  path,
  organizationId,
}: {
  path: keyof typeof organizationPages
  organizationId: string
}) {
  const { permission, title, Page } = organizationPages[path]
  return (
    <OrganizationRoute permission={permission} title={title()}>
      <Suspense fallback={<PageLoading />}>
        <Page organizationId={organizationId} />
      </Suspense>
    </OrganizationRoute>
  )
}

function ResourceArea({ path, organizationId }: { path: ConsolePath; organizationId?: string }) {
  const scope =
    consoleRoutes[path].scope === 'organization' && organizationId
      ? { type: 'organization' as const, organizationId }
      : { type: 'platform' as const }
  let page
  switch (path) {
    case '/organization/applications':
      if (scope.type !== 'organization') {
        return null
      }
      page = <ApplicationsPage organizationId={scope.organizationId} />
      break
    case '/platform/accounts':
      page = <PlatformAccountsPage />
      break
    case '/platform/certificates':
      page = <PlatformCertificatesPage />
      break
    case '/platform/certificates/trust-domains':
      page = <PlatformTrustDomainsPage />
      break
    case '/platform/certificates/profiles':
      page = <PlatformCertificateProfilesPage />
      break
    case '/platform/identity-sources':
      page = <PlatformIdentitySourcesPage />
      break
    case '/platform/certificates/workload-identities':
      page = <PlatformWorkloadIdentitiesPage />
      break
    case '/dictionaries':
    case '/dictionaries/platform':
      page = <DictionariesPage scope={scope} />
      break
    case '/organization/files':
      page = <FilesPage scope={scope} />
      break
    case '/dictionaries/jobs':
      page = <DictionaryJobsPage scope={scope} />
      break
    case '/organization/approvals':
      page = <ApprovalsPage scope={scope} />
      break
    case '/organization/approvals/workflow':
      page = <ApprovalWorkflowPage scope={scope} />
      break
    case '/parameters':
    case '/parameters/platform':
      page = <ParametersPage scope={scope} />
      break
    case '/announcement-management':
    case '/announcement-management/platform':
      page = <AnnouncementsPage scope={scope} />
      break
    case '/audit/platform':
      page = <AuditPage />
      break
    default:
      return null
  }
  return (
    <BusinessRoute key={path} path={path}>
      <Suspense fallback={<PageLoading />}>{page}</Suspense>
    </BusinessRoute>
  )
}

function getDestination(
  path: string,
  location: string,
  {
    phase,
    bootstrap,
    session,
  }: Pick<ReturnType<typeof useKeylo.getState>, 'phase' | 'bootstrap' | 'session'>,
) {
  let destination: string | undefined
  if (phase === 'ready' && bootstrap) {
    if (bootstrap.installation === 'setup_required' && path !== '/setup') {
      destination = '/setup'
    } else if (bootstrap.installation === 'ready') {
      if (path === '/' || path === '/setup') {
        destination = session ? homeTab : '/sign-in'
      } else if (isProtectedPath(path) && !session) {
        destination = signInPath(path)
      } else if (path === '/sign-in' && session) {
        destination = safeReturn(new URLSearchParams(location.split('?')[1]).get('return'))
      } else if (path === '/accept-invitation' && session) {
        destination = homeTab
      } else if (
        !session &&
        !isProtectedPath(path) &&
        !['/sign-in', '/accept-invitation'].includes(path)
      ) {
        destination = '/sign-in'
      }
    }
  }
  return destination
}

function AuthenticatedArea({ path, session }: { path: string; session: Session }) {
  const scope = currentBusinessScope(session)
  // 仅外壳跨页面保留；业务页面仍按路径卸载，原授权与数据范围组件不变。
  return (
    <ConsoleLayout key={session.user.id}>
      {isOrganizationPath(path) ? (
        <OrganizationArea
          key={path}
          path={path}
          organizationId={session.active_organization_id ?? ''}
        />
      ) : isConsolePath(path) ? (
        <ResourceArea
          key={path}
          path={path}
          organizationId={scope.type === 'organization' ? scope.organizationId : undefined}
        />
      ) : path === '/inbox/announcements' ? (
        <Suspense fallback={<PageLoading />}>
          <PublishedAnnouncementsPage />
        </Suspense>
      ) : path === '/inbox' ? (
        <Suspense fallback={<PageLoading />}>
          <InboxPage />
        </Suspense>
      ) : path === homeTab || path === '/setup/account' ? (
        <AccountArea key={path} account={path === '/setup/account'} />
      ) : (
        <div className="grid gap-3">
          <h1 className="text-xl font-semibold">{m.error_page_not_found()}</h1>
          <p className="text-muted-foreground">{m.error_page_not_found_description()}</p>
          <PageLink href={homeTab} className="text-primary underline">
            {m.keylo_back_overview()}
          </PageLink>
        </div>
      )}
    </ConsoleLayout>
  )
}

export function KeyloApp() {
  const keyboardNavigation = useRef(false)
  const security = useSessionSecurity()
  const location = useLocation()
  const path = location.split('?')[0]
  const loginEntry = path === '/sign-in'
  const { phase, bootstrap, session, error, initialize, reload } = useKeylo()
  const siteName =
    !bootstrap || bootstrap.site_name === 'Keylo' ? 'Keylo Console' : bootstrap.site_name
  const destination = security.sessionLocked
    ? undefined
    : getDestination(path, location, { phase, bootstrap, session })
  useEffect(() => {
    void initialize()
  }, [initialize])
  useLayoutEffect(() => {
    function keyboard(event: KeyboardEvent) {
      if (['Tab', 'Enter', ' '].includes(event.key) || event.altKey) {
        keyboardNavigation.current = true
      }
    }
    function pointer() {
      keyboardNavigation.current = false
    }
    document.addEventListener('keydown', keyboard, true)
    document.addEventListener('pointerdown', pointer, true)
    return () => {
      document.removeEventListener('keydown', keyboard, true)
      document.removeEventListener('pointerdown', pointer, true)
    }
  }, [])
  useEffect(() => {
    if (destination) {
      navigate(destination, true)
    }
  }, [destination])
  useLayoutEffect(() => {
    if (loginEntry) {
      return
    }
    if (phase !== 'ready' || destination) {
      document.title = siteName
    }
    const previousFocus = document.activeElement
    function focusHeading() {
      const heading = document.querySelector('main h1')
      if (!(heading instanceof HTMLElement)) {
        return false
      }
      if (document.activeElement !== previousFocus && document.activeElement !== document.body) {
        return true
      }
      heading.tabIndex = -1
      heading.setAttribute('data-route-focus', '')
      heading.toggleAttribute('data-keyboard-focus', keyboardNavigation.current)
      heading.focus({ preventScroll: true })
      return true
    }
    if (focusHeading()) {
      return
    }
    // 懒加载页面的标题可能在路由提交后才出现。用户已移动焦点时保留其选择。
    const observer = new MutationObserver(() => {
      if (focusHeading()) {
        observer.disconnect()
      }
    })
    observer.observe(document.body, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [location, phase, siteName, destination, loginEntry])

  if (security.sessionLocked) {
    return <SessionCheckPage security={security} />
  }

  if (loginEntry && !destination) {
    return (
      <KeyloAuthFrame siteName={siteName}>
        <SignInPage
          available={phase === 'ready' && bootstrap?.installation === 'ready' && !session}
          checking={phase === 'idle' || phase === 'loading'}
          error={phase === 'error' ? error : undefined}
          unavailable={phase === 'ready' && bootstrap?.installation === 'unavailable'}
          mfaUnavailable={Boolean(bootstrap?.mfa_setup_required && !bootstrap.mfa_setup_available)}
          retry={() => void reload()}
        />
      </KeyloAuthFrame>
    )
  }

  if (phase === 'idle' || phase === 'loading' || destination) {
    return <EntryLoading />
  }
  if (phase === 'error' || bootstrap?.installation === 'unavailable') {
    return (
      <AuthFailure
        error={error}
        unavailable={phase !== 'error'}
        mfaUnavailable={Boolean(bootstrap?.mfa_setup_required && !bootstrap.mfa_setup_available)}
        retry={() => void reload()}
      />
    )
  }
  if (path === '/setup') {
    return (
      <KeyloAuthFrame siteName={siteName}>
        <SetupPage />
      </KeyloAuthFrame>
    )
  }
  if (path === '/accept-invitation' && !session) {
    return (
      <KeyloAuthFrame siteName={siteName}>
        {bootstrap?.modules.includes('organization-management') ? (
          <AcceptInvitationPage />
        ) : (
          <div className="grid gap-4">
            <p role="alert">{m.keylo_module_disabled()}</p>
            <PageLink href="/sign-in" className="text-primary underline">
              {m.keylo_return_login()}
            </PageLink>
          </div>
        )}
      </KeyloAuthFrame>
    )
  }
  if (session) {
    return (
      <>
        <AuthenticatedArea path={path} session={session} />
        <SessionSecurityDialog security={security} />
      </>
    )
  }
  return (
    <main className="bg-background flex min-h-svh flex-col items-center justify-center gap-3 p-6">
      <h1 className="text-xl font-semibold">{m.error_page_not_found()}</h1>
      <p className="text-muted-foreground">{m.error_page_not_found_description()}</p>
      <PageLink href="/sign-in" className="text-primary underline">
        {m.keylo_return_login()}
      </PageLink>
    </main>
  )
}
