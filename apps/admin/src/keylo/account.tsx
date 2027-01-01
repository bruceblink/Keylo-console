import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { ChevronDown } from 'lucide-react'
import { useId, useState } from 'react'

import { AccountEmailPanel } from './account-email'
import { AccountPermissionGroups } from './account-permission-groups'
import { AccountTotp } from './account-totp'
import { type PlatformPermission, type Session } from './contracts'
import { ErrorNotice, useFeedback, useFieldFocus } from './feedback'
import { PageHeader, permissionLabel } from './org-ui'
import { PersonalProfileCard } from './personal-profile'
import { logoutSession, refreshSession, selectOrganization } from './session-actions'
import { useKeylo } from './store'
import { usePageTitle } from './title'
import { WorkbenchPanel } from './workbench'

function platformPermissionLabel(permission: PlatformPermission) {
  const labels: Record<PlatformPermission, () => string> = {
    'platform.accounts.read': m.keylo_perm_platform_accounts_read,
    'platform.accounts.write': m.keylo_perm_platform_accounts_write,
    'platform.announcements.read': m.keylo_perm_announcements_read,
    'platform.announcements.write': m.keylo_perm_announcements_write,
    'platform.announcements.publish': m.keylo_perm_announcements_publish,
    'platform.audit.read': m.keylo_perm_platform_audit_read,
    'platform.login_statistics.read': m.keylo_perm_login_statistics,
    'platform.dictionaries.read': m.keylo_perm_dictionaries_read,
    'platform.dictionaries.delete': m.keylo_perm_dictionaries_delete,
    'platform.dictionaries.write': m.keylo_perm_dictionaries_write,
    'platform.identity_sources.read': m.keylo_perm_platform_identity_sources_read,
    'platform.identity_sources.write': m.keylo_perm_platform_identity_sources_write,
    'platform.private_ca.certificates.read': m.keylo_perm_platform_certificates_read,
    'platform.private_ca.certificates.write': m.keylo_perm_platform_certificates_write,
    'platform.private_ca.trust_domains.read': m.keylo_perm_platform_trust_domains_read,
    'platform.private_ca.trust_domains.write': m.keylo_perm_platform_trust_domains_write,
    'platform.private_ca.profiles.read': m.keylo_perm_platform_certificate_profiles_read,
    'platform.private_ca.profiles.write': m.keylo_perm_platform_certificate_profiles_write,
    'platform.workload_identities.read': m.keylo_perm_platform_workload_identities_read,
    'platform.workload_identities.write': m.keylo_perm_platform_workload_identities_write,
    'platform.parameters.read': m.keylo_perm_parameters_read,
    'platform.parameters.write': m.keylo_perm_parameters_write,
  }
  return labels[permission]()
}

export function AccountPermissions({ session, locked }: { session: Session; locked: boolean }) {
  const organizationHeading = useId()
  const platformHeading = useId()
  const active = session.organizations.some((org) => org.id === session.active_organization_id)
  const showPlatform = !locked && session.platform_permissions.length > 0
  const showOrganizationPermissions = !locked && active && session.permissions.length > 0
  return (
    <div
      className={
        showPlatform && showOrganizationPermissions
          ? 'grid min-w-0 items-start gap-3 @3xl/content:grid-cols-2'
          : 'grid min-w-0 gap-3'
      }
    >
      <section
        aria-labelledby={organizationHeading}
        className="bg-card text-card-foreground grid min-w-0 content-start gap-3 rounded-xl border p-4"
      >
        <h2 id={organizationHeading} className="text-base font-semibold tracking-tight">
          {m.keylo_permissions()}
        </h2>
        <div className="content-indent">
          {showOrganizationPermissions ? (
            <AccountPermissionGroups permissions={session.permissions} label={permissionLabel} />
          ) : (
            <p className="text-muted-foreground text-sm">{m.keylo_no_permissions()}</p>
          )}
        </div>
      </section>
      {showPlatform && (
        <section
          aria-labelledby={platformHeading}
          className="bg-card text-card-foreground grid min-w-0 content-start gap-3 rounded-xl border p-4"
        >
          <h2 id={platformHeading} className="text-base font-semibold tracking-tight">
            {m.keylo_platform_permissions()}
          </h2>
          <div className="content-indent">
            <AccountPermissionGroups
              permissions={session.platform_permissions}
              label={platformPermissionLabel}
            />
          </div>
        </section>
      )}
    </div>
  )
}

function AccountOrganization({
  session,
  selected,
  setSelected,
  disabled,
  submit,
  overview,
}: {
  session: Session
  selected: string
  setSelected: (value: string) => void
  disabled: boolean
  submit: () => void
  overview: boolean
}) {
  const active = session.organizations.some((org) => org.id === session.active_organization_id)
  return (
    <section
      className={
        overview
          ? 'grid min-w-0 content-start gap-2'
          : 'bg-card text-card-foreground grid min-w-0 content-start gap-3 rounded-xl border p-4'
      }
    >
      {!overview && (
        <h2 className="text-base font-semibold tracking-tight">
          {m.keylo_account_organization_selection()}
        </h2>
      )}
      <form
        method="post"
        className={
          overview
            ? 'grid min-w-0 gap-2 @2xl/content:grid-cols-[minmax(0,20rem)_auto] @2xl/content:items-end @2xl/content:justify-start'
            : 'content-indent grid min-w-0 gap-2 @2xl/content:grid-cols-[minmax(0,1fr)_auto] @2xl/content:items-end'
        }
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <div className="grid min-w-0 gap-1.5">
          <label htmlFor="keylo-organization" className="text-muted-foreground text-xs font-medium">
            {m.keylo_current_org()}
          </label>
          <select
            id="keylo-organization"
            name="organization_id"
            className="border-input bg-background focus-visible:ring-ring h-10 w-full min-w-0 rounded-lg border px-3 text-sm focus-visible:ring-2"
            value={selected}
            onChange={(event) => setSelected(event.target.value)}
            disabled={disabled}
          >
            <option value="">{m.keylo_choose_org()}</option>
            {session.organizations.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name}
              </option>
            ))}
          </select>
        </div>
        {!active && <p className="text-muted-foreground text-sm">{m.keylo_no_org()}</p>}
        <Button
          type="submit"
          variant="outline"
          className="h-10 justify-self-start px-4"
          disabled={disabled || !selected || selected === session.active_organization_id}
        >
          {m.keylo_switch_org()}
        </Button>
      </form>
    </section>
  )
}

function OverviewPermissionSummary({ session, locked }: { session: Session; locked: boolean }) {
  const active = session.organizations.some((org) => org.id === session.active_organization_id)
  const count = (active ? session.permissions.length : 0) + session.platform_permissions.length
  return (
    <details className="group min-w-0 @3xl/content:col-span-2">
      <summary className="border-input focus-visible:ring-ring flex h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm font-medium focus-visible:ring-2">
        {m.keylo_role_permissions()}
        {!locked && (
          <span className="text-muted-foreground text-xs tabular-nums">
            {m.keylo_permission_group_count({ count })}
          </span>
        )}
        <ChevronDown
          aria-hidden="true"
          className="text-muted-foreground ms-auto size-4 group-open:rotate-180"
        />
      </summary>
      <div className="mt-3">
        <AccountPermissions session={session} locked={locked} />
      </div>
    </details>
  )
}

function AccountContent({ account }: { account: boolean }) {
  const { session, scopeVersion, logoutUncertain, organizationUncertain, transitioning } =
    useKeylo()
  const [selected, setSelected] = useState(session?.active_organization_id ?? '')
  const [notice, setNotice] = useState('')
  const feedback = useFeedback()
  const focusField = useFieldFocus()
  const title = account ? m.keylo_account() : m.keylo_admin()
  usePageTitle(title)

  if (!session) {
    return null
  }
  const locked = transitioning || logoutUncertain || organizationUncertain

  function switchOrg() {
    setNotice('')
    void feedback.run(async () => {
      try {
        await selectOrganization(selected)
        setNotice(m.keylo_org_switched())
      } catch (error) {
        setSelected(useKeylo.getState().session?.active_organization_id ?? '')
        throw error
      } finally {
        focusField('organization')
      }
    })
  }

  function refresh() {
    setNotice('')
    void feedback.run(async () => {
      await refreshSession()
      setSelected(useKeylo.getState().session?.active_organization_id ?? '')
      setNotice(m.keylo_session_refreshed())
    })
  }

  function logout() {
    setNotice('')
    void feedback.run(logoutSession)
  }

  return (
    <>
      {account ? (
        <PageHeader title={title} description={m.keylo_account_intro()} />
      ) : (
        <PageHeader title={title} description={m.keylo_workbench_description()} />
      )}
      <div className="content-indent grid min-w-0 gap-4">
        <ErrorNotice error={feedback.error} seconds={feedback.seconds} />
        {notice && (
          <p role="status" className="text-muted-foreground text-sm">
            {notice}
          </p>
        )}
        <div
          className={
            account
              ? 'grid min-w-0 gap-3'
              : 'bg-card grid min-w-0 items-end gap-3 rounded-xl border p-3 @3xl/content:grid-cols-[minmax(0,1fr)_auto] @3xl/content:p-4'
          }
        >
          {transitioning ? (
            <p role="status">{m.keylo_session_transition()}</p>
          ) : (
            <AccountOrganization
              session={session}
              selected={selected}
              setSelected={setSelected}
              disabled={feedback.busy || locked || Boolean(feedback.seconds)}
              submit={switchOrg}
              overview={!account}
            />
          )}
          {!account && <OverviewPermissionSummary session={session} locked={locked} />}
        </div>
        {account ? (
          <PersonalProfileCard
            key={`${session.user.id}:${scopeVersion}`}
            userId={session.user.id}
            locked={locked}
          />
        ) : (
          <WorkbenchPanel />
        )}
        {account && <AccountEmailPanel locked={locked} />}
        {account && <AccountPermissions session={session} locked={locked} />}
        {account && <AccountTotp locked={locked} />}
        <div className="flex flex-wrap gap-2 border-t pt-4">
          <Button
            variant="outline"
            className="h-11 px-4"
            disabled={feedback.busy || transitioning || Boolean(feedback.seconds)}
            onClick={refresh}
          >
            {m.keylo_refresh()}
          </Button>
          <Button
            variant="destructive"
            className="h-11 px-4"
            disabled={feedback.busy || locked || Boolean(feedback.seconds)}
            onClick={logout}
          >
            {m.keylo_logout()}
          </Button>
        </div>
      </div>
    </>
  )
}

export function AccountArea({ account }: { account: boolean }) {
  return <AccountContent account={account} />
}
