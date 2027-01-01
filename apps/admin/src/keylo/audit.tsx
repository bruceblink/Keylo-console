import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { formatDateTime } from '@/lib/format-date'
import { m } from '@/paraglide/messages.js'
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import {
  buildAuditFilters,
  emptyAuditDraft,
  initialAuditOperation,
  type AuditDraft,
} from './audit-logic'
import { type PlatformAuditEvent } from './business-contracts'
import { readBusinessScope } from './business-read'
import { keyloClient } from './client'
import {
  auditResultSchema,
  organizationPermissionSchema,
  type AuditEvent,
  type AuditParams,
} from './contracts'
import { ErrorNotice, useRetrySeconds } from './feedback'
import {
  ListBody,
  ListCell,
  ListHead,
  ListHeader,
  ListPanel,
  ListPanelFooter,
  ListPanelToolbar,
  ListRow,
  ListStatus,
  ListTable,
} from './list-panel'
import { organizationKey } from './member-queries'
import { navigate } from './navigation'
import { useOrgAccess } from './org-access'
import { PageHeader, Pagination, permissionLabel, roleLabel } from './org-ui'
import { PageLoading } from './page-loading'
import { useKeylo } from './store'
import { usePageTitle } from './title'

function auditTime(value: string) {
  return formatDateTime(value, Intl.DateTimeFormat().resolvedOptions().timeZone)
}

function resultLabel(result: AuditEvent['result']) {
  switch (result) {
    case 'success':
      return m.keylo_audit_success()
    case 'denied':
      return m.keylo_audit_denied()
    case 'failed':
      return m.keylo_audit_failed()
  }
}

function actionLabel(action: string) {
  switch (action) {
    case 'account.enable':
      return m.keylo_account_action_enable()
    case 'account.disable':
      return m.keylo_account_action_disable()
    case 'account.profile.replace':
      return m.keylo_profile_action()
    case 'identity_source.enable':
      return m.keylo_identity_sources_action_enable()
    case 'identity_source.disable':
      return m.keylo_identity_sources_action_disable()
    case 'identity_source.create':
      return m.keylo_identity_sources_action_create()
    case 'identity_source.replace':
      return m.keylo_identity_sources_action_replace()
    case 'certificate.revoke':
      return m.keylo_certificates_action_revoke()
    case 'certificate.renewal_recover':
      return m.keylo_certificates_action_renewal_recover()
    case 'trust_domain.disable':
      return m.keylo_trust_domains_action_disable()
    case 'trust_domain.create':
      return m.keylo_trust_domains_action_create()
    case 'certificate_profile.activate':
      return m.keylo_certificate_profiles_action_activate()
    case 'certificate_profile.create':
      return m.keylo_certificate_profiles_action_create()
    case 'workload_identity.create':
      return m.keylo_workload_identities_action_create()
    case 'workload_identity.disable':
      return m.keylo_workload_identities_action_disable()
    case 'workload_identity.revoke':
      return m.keylo_workload_identities_action_revoke()
    case 'member.roles.replace':
      return m.keylo_audit_action_roles()
    case 'role.create':
      return m.keylo_audit_action_create_role()
    case 'role.replace':
      return m.keylo_audit_action_edit_role()
    case 'role.disable':
      return m.keylo_audit_action_disable_role()
    case 'role.enable':
      return m.keylo_audit_action_enable_role()
    case 'department.create':
      return m.keylo_department_action_create()
    case 'department.replace':
      return m.keylo_department_action_edit()
    case 'department.disable':
      return m.keylo_department_action_disable()
    case 'department.enable':
      return m.keylo_department_action_enable()
    case 'application.create':
      return m.keylo_applications_action_create()
    case 'application.replace':
      return m.keylo_applications_action_edit()
    case 'application.enable':
      return m.keylo_applications_action_enable()
    case 'application.disable':
      return m.keylo_applications_action_disable()
    case 'invitation.create':
      return m.keylo_audit_action_invite()
    case 'invitation.accept':
      return m.keylo_audit_action_accept()
    default:
      return action
  }
}

function AuditFilters({
  draft,
  setDraft,
  invalid,
  onSearch,
  onClear,
  disabled,
}: {
  draft: AuditDraft
  setDraft: (draft: AuditDraft) => void
  invalid?: keyof AuditDraft
  onSearch: () => void
  onClear: () => void
  disabled: boolean
}) {
  const fields = [
    ['operation', m.keylo_audit_operation(), 'text'],
    ['request', m.keylo_audit_request(), 'text'],
    ['actor', m.keylo_audit_actor(), 'text'],
    ['target', m.keylo_audit_target(), 'text'],
    ['from', m.keylo_audit_from(), 'datetime-local'],
    ['to', m.keylo_audit_to(), 'datetime-local'],
  ] as const
  return (
    <form
      className="border-border grid gap-2.5 border-b px-4 py-3"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        onSearch()
      }}
    >
      <div className="grid min-w-0 gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {fields.map(([field, label, type]) => (
          <div key={field} className="grid min-w-0 gap-1">
            <label htmlFor={`audit-${field}`} className="text-sm font-medium">
              {label}
            </label>
            <Input
              id={`audit-${field}`}
              type={type}
              className="min-w-0"
              value={draft[field]}
              aria-invalid={invalid === field}
              aria-describedby={invalid === field ? 'audit-invalid' : undefined}
              onChange={(event) => setDraft({ ...draft, [field]: event.target.value })}
            />
          </div>
        ))}
        <div className="grid min-w-0 gap-1">
          <label htmlFor="audit-action" className="text-sm font-medium">
            {m.keylo_audit_action_code()}
          </label>
          <Input
            id="audit-action"
            className="min-w-0"
            placeholder="approval.execute"
            value={draft.action}
            aria-invalid={invalid === 'action'}
            aria-describedby={invalid === 'action' ? 'audit-invalid' : undefined}
            onChange={(event) => setDraft({ ...draft, action: event.target.value })}
          />
        </div>
        <div className="grid min-w-0 gap-1">
          <label htmlFor="audit-result" className="text-sm font-medium">
            {m.keylo_audit_result()}
          </label>
          <select
            id="audit-result"
            className="border-input bg-background focus-visible:ring-ring h-9 min-w-0 rounded-md border px-3 text-sm focus-visible:ring-2"
            value={draft.result}
            aria-invalid={invalid === 'result'}
            aria-describedby={invalid === 'result' ? 'audit-invalid' : undefined}
            onChange={(event) => setDraft({ ...draft, result: event.target.value })}
          >
            <option value="">{m.keylo_audit_all_results()}</option>
            {auditResultSchema.options.map((result) => (
              <option key={result} value={result}>
                {resultLabel(result)}
              </option>
            ))}
          </select>
        </div>
      </div>
      {invalid && (
        <p id="audit-invalid" role="alert" className="text-destructive text-sm">
          {m.keylo_audit_invalid()}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={disabled}>
          {m.keylo_audit_query()}
        </Button>
        <Button type="button" variant="outline" disabled={disabled} onClick={onClear}>
          {m.keylo_audit_clear()}
        </Button>
      </div>
    </form>
  )
}

function AuditChangeList({ values, permissions }: { values: string[]; permissions: boolean }) {
  return values.length ? (
    <ul className="grid gap-1">
      {values.map((value) => {
        if (!permissions) {
          return <li key={value}>{roleLabel(value)}</li>
        }
        const permission = organizationPermissionSchema.safeParse(value)
        return <li key={value}>{permission.success ? permissionLabel(permission.data) : value}</li>
      })}
    </ul>
  ) : (
    <span className="text-muted-foreground">{m.keylo_audit_none()}</span>
  )
}

function AuditChangeSummary({
  change,
  permissions = false,
}: {
  change: { before: string[]; after: string[] }
  permissions?: boolean
}) {
  const rows = [
    [permissions ? m.keylo_audit_permissions_before() : m.keylo_audit_before(), change.before],
    [permissions ? m.keylo_audit_permissions_after() : m.keylo_audit_after(), change.after],
    [
      permissions ? m.keylo_role_edit_added() : m.keylo_audit_added(),
      change.after.filter((value) => !change.before.includes(value)),
    ],
    [
      permissions ? m.keylo_role_edit_removed() : m.keylo_audit_removed(),
      change.before.filter((value) => !change.after.includes(value)),
    ],
  ] as const
  return rows.map(([label, values]) => (
    <div key={label} className="grid gap-1 sm:grid-cols-[8rem_1fr]">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 wrap-anywhere">
        <AuditChangeList values={values} permissions={permissions} />
      </dd>
    </div>
  ))
}

function AuditDetails({ event }: { event: AuditEvent | PlatformAuditEvent }) {
  const change = 'role_change' in event ? event.role_change : undefined
  const permissionChange =
    event.action === 'role.replace' &&
    event.result === 'success' &&
    'role_definition_change' in event
      ? event.role_definition_change
      : undefined
  const details = [
    [m.keylo_audit_action(), event.action],
    [m.keylo_audit_actor_label(), event.actor_id],
    [m.keylo_audit_target_label(), `${event.target_type}: ${event.target_id}`],
    [m.keylo_audit_time(), auditTime(event.occurred_at)],
    [m.keylo_audit_result(), resultLabel(event.result)],
    [m.keylo_audit_operation(), event.operation_id],
    [m.keylo_audit_request(), event.request_id],
  ]
  return (
    <Dialog>
      <DialogPrimitive.Trigger render={<Button type="button" variant="outline" size="sm" />}>
        {m.keylo_audit_details()}
      </DialogPrimitive.Trigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{m.keylo_audit_detail_title()}</DialogTitle>
          <DialogDescription>{m.keylo_audit_description()}</DialogDescription>
        </DialogHeader>
        <dl className="grid gap-3">
          {details.map(([label, value]) => (
            <div key={label} className="grid gap-1 sm:grid-cols-[8rem_1fr]">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="min-w-0 wrap-anywhere tabular-nums">{value || '—'}</dd>
            </div>
          ))}
          {change && <AuditChangeSummary change={change} />}
          {permissionChange && <AuditChangeSummary change={permissionChange} permissions />}
        </dl>
      </DialogContent>
    </Dialog>
  )
}

function AuditTable({ events }: { events: (AuditEvent | PlatformAuditEvent)[] }) {
  return (
    <ListTable label={m.keylo_audit_page()}>
      <ListHeader>
        <ListRow>
          <ListHead>{m.keylo_audit_action()}</ListHead>
          <ListHead className="hidden @md/list-panel:table-cell">
            {m.keylo_audit_actor_label()}
          </ListHead>
          <ListHead className="hidden @sm/list-panel:table-cell">{m.keylo_audit_time()}</ListHead>
          <ListHead className="hidden @3xl/list-panel:table-cell">
            {m.keylo_audit_operation()}
          </ListHead>
          <ListHead className="hidden @xl/list-panel:table-cell">{m.keylo_audit_result()}</ListHead>
          <ListHead className="text-end">{m.keylo_member_actions()}</ListHead>
        </ListRow>
      </ListHeader>
      <ListBody>
        {events.map((event) => (
          <ListRow key={event.id}>
            <ListCell className="wrap-anywhere whitespace-normal">
              <p className="font-medium">{actionLabel(event.action)}</p>
              <div className="text-muted-foreground grid gap-1 text-xs @md/list-panel:hidden">
                <span>
                  {m.keylo_audit_actor_label()}: {event.actor_id || '—'}
                </span>
                <span className="tabular-nums @sm/list-panel:hidden">
                  {auditTime(event.occurred_at)}
                </span>
                <span className="tabular-nums @3xl/list-panel:hidden">
                  {m.keylo_audit_operation()}: {event.operation_id}
                </span>
              </div>
              <span className="text-muted-foreground hidden text-xs wrap-anywhere tabular-nums @md/list-panel:block @3xl/list-panel:hidden">
                {m.keylo_audit_operation()}: {event.operation_id}
              </span>
            </ListCell>
            <ListCell className="hidden wrap-anywhere whitespace-normal @md/list-panel:table-cell">
              {event.actor_id || '—'}
            </ListCell>
            <ListCell className="hidden tabular-nums @sm/list-panel:table-cell">
              {auditTime(event.occurred_at)}
            </ListCell>
            <ListCell className="hidden wrap-anywhere whitespace-normal tabular-nums @3xl/list-panel:table-cell">
              {event.operation_id}
            </ListCell>
            <ListCell className="hidden @xl/list-panel:table-cell">
              <ListStatus tone={event.result === 'success' ? 'success' : 'destructive'}>
                {resultLabel(event.result)}
              </ListStatus>
            </ListCell>
            <ListCell className="text-end">
              <AuditDetails event={event} />
            </ListCell>
          </ListRow>
        ))}
      </ListBody>
    </ListTable>
  )
}

function AuditResults({
  pending,
  error,
  failed,
  data,
  fetching,
  seconds,
  onRefresh,
  onPage,
}: {
  pending: boolean
  error: unknown
  failed: boolean
  data?: {
    items: (AuditEvent | PlatformAuditEvent)[]
    pagination: { page: number; page_size: number; total: number; total_pages: number }
  }
  fetching: boolean
  seconds: number
  onRefresh: () => void
  onPage: (page: number) => void
}) {
  return (
    <>
      {pending && <PageLoading />}
      {Boolean(error) && (
        <div className="grid justify-items-start gap-3">
          <ErrorNotice error={error} seconds={seconds} />
          <Button variant="outline" disabled={Boolean(seconds)} onClick={onRefresh}>
            {m.keylo_retry()}
          </Button>
        </div>
      )}
      {!failed &&
        data &&
        (data.items.length ? (
          <>
            <AuditTable events={data.items} />
            <ListPanelFooter>
              <Pagination
                pagination={data.pagination}
                onPageChange={onPage}
                disabled={fetching || Boolean(seconds)}
              />
            </ListPanelFooter>
          </>
        ) : (
          <p className="text-muted-foreground py-16 text-center text-sm">{m.keylo_audit_empty()}</p>
        ))}
    </>
  )
}

export function AuditPage({ organizationId }: { organizationId?: string }) {
  const title = organizationId ? m.keylo_audit_page() : m.keylo_platform_audit_page()
  usePageTitle(title)
  const { can } = useOrgAccess()
  const { scopeVersion } = useKeylo()
  const [draft, setDraft] = useState<AuditDraft>(() => ({
    ...emptyAuditDraft,
    operation: initialAuditOperation(window.location.search),
  }))
  const [params, setParams] = useState<AuditParams>(() => {
    const operation = initialAuditOperation(window.location.search)
    return operation ? { operation_id: operation } : {}
  })
  const [invalid, setInvalid] = useState<keyof AuditDraft>()
  const [page, setPage] = useState(1)
  const query = useQuery({
    queryKey: [
      ...(organizationId ? organizationKey(organizationId) : ['keylo', 'platform']),
      'audit-events',
      scopeVersion,
      params,
      page,
    ],
    queryFn: ({ signal }) =>
      readBusinessScope(
        () =>
          organizationId
            ? keyloClient.listOrganizationAuditEvents(
                organizationId,
                { ...params, page, page_size: 20 },
                signal,
              )
            : keyloClient.listPlatformAuditEvents({ ...params, page, page_size: 20 }, signal),
        scopeVersion,
        organizationId ? '/audit' : '/audit/platform',
      ),
    enabled: !organizationId || can('organization.audit.read'),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retryOnMount: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  function search() {
    if (seconds) {
      return
    }
    const result = buildAuditFilters(draft, organizationId ? 'organization' : 'platform')
    if (result.invalid) {
      setInvalid(result.invalid)
      document.getElementById(`audit-${result.invalid}`)?.focus()
      return
    }
    setInvalid(undefined)
    if (window.location.search) {
      navigate(organizationId ? '/audit' : '/audit/platform', true)
    }
    if (page === 1 && JSON.stringify(params) === JSON.stringify(result.params)) {
      void query.refetch()
    } else {
      setParams(result.params)
      setPage(1)
    }
  }
  function clear() {
    if (seconds) {
      return
    }
    setDraft(emptyAuditDraft)
    setInvalid(undefined)
    setParams({})
    setPage(1)
    if (window.location.search) {
      navigate(organizationId ? '/audit' : '/audit/platform', true)
    }
  }
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <ListPanel fill>
        <ListPanelToolbar>
          <PageHeader title={title} description={m.keylo_audit_description()} compact />
        </ListPanelToolbar>
        <AuditFilters
          draft={draft}
          setDraft={(next) => {
            setDraft(next)
            setInvalid(undefined)
          }}
          invalid={invalid}
          onSearch={search}
          onClear={clear}
          disabled={Boolean(seconds)}
        />
        <AuditResults
          pending={query.isPending}
          error={query.error}
          failed={query.isError}
          data={query.data}
          fetching={query.isFetching}
          seconds={seconds}
          onRefresh={() => void query.refetch()}
          onPage={setPage}
        />
      </ListPanel>
    </div>
  )
}
