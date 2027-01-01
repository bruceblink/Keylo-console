import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { readBusinessScope } from './business-read'
import { keyloClient } from './client'
import { directoryTextSchema } from './directory-query'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { Pagination } from './org-ui'
import type { PlatformTrustDomain } from './platform-trust-domain-contracts'
import { useKeylo } from './store'

export type SelectedTrustDomain = Pick<PlatformTrustDomain, 'id' | 'name'>

function TrustDomainSearch({ q, onSearch }: { q?: string; onSearch: (q?: string) => void }) {
  const [text, setText] = useState(q ?? '')
  const [badSearch, setBadSearch] = useState(false)
  function search() {
    const parsed = directoryTextSchema.safeParse(text)
    if (!parsed.success && (text.trim() || /[\p{Cc}]/u.test(text))) {
      setBadSearch(true)
      return
    }
    setBadSearch(false)
    onSearch(parsed.success ? parsed.data : undefined)
  }
  return (
    <>
      <div className="flex min-w-0 flex-wrap gap-2">
        <div className="flex min-w-0 flex-1 basis-40 gap-2">
          <Input
            id="keylo-profile_create_domain"
            type="search"
            className="h-9 flex-1 pointer-coarse:h-11"
            aria-label={m.keylo_trust_domains_search()}
            placeholder={m.keylo_trust_domains_search()}
            value={text}
            aria-invalid={badSearch}
            onChange={(event) => {
              setText(event.target.value)
              setBadSearch(false)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                search()
              }
            }}
          />
          <Button
            type="button"
            variant="outline"
            className="h-9 pointer-coarse:h-11"
            onClick={search}
          >
            {m.keylo_applications_query()}
          </Button>
        </div>
        <Button
          type="button"
          variant="ghost"
          className="h-9 pointer-coarse:h-11"
          disabled={!text && !q}
          onClick={() => {
            setText('')
            setBadSearch(false)
            onSearch(undefined)
          }}
        >
          {m.keylo_applications_clear()}
        </Button>
      </div>
      {badSearch && (
        <p role="alert" className="text-destructive text-sm">
          {m.keylo_applications_search_invalid()}
        </p>
      )}
    </>
  )
}

function TrustDomainChoices({
  items,
  value,
  onChange,
}: {
  items: PlatformTrustDomain[]
  value?: SelectedTrustDomain
  onChange: (domain: SelectedTrustDomain) => void
}) {
  const active = items.filter((domain) => domain.status === 'active')
  if (!active.length) {
    return (
      <p role="status" className="text-muted-foreground text-sm">
        {m.keylo_certificate_profiles_no_domains()}
      </p>
    )
  }
  return (
    <div className="border-border grid max-h-40 gap-1 overflow-y-auto rounded-lg border p-2">
      {active.map((domain) => (
        <label
          key={domain.id}
          className="flex min-w-0 items-center gap-2 rounded px-2 py-1.5 text-sm wrap-anywhere"
        >
          <input
            type="radio"
            name="profile_create_domain_choice"
            checked={value?.id === domain.id}
            onChange={() => onChange(domain)}
          />
          {domain.name}
        </label>
      ))}
    </div>
  )
}

/** 只查询活跃的平台域。选择来自查询结果，跨页搜索时保留已选域。 */
export function ActiveTrustDomainPicker({
  value,
  onChange,
  disabled,
  invalid,
  inactive,
}: {
  value?: SelectedTrustDomain
  onChange: (domain: SelectedTrustDomain) => void
  disabled: boolean
  invalid: boolean
  inactive: boolean
}) {
  const session = useKeylo((state) => state.session)
  const scope = useKeylo((state) => state.scopeVersion)
  const allowed = session?.platform_permissions.includes('platform.private_ca.trust_domains.read')
  const canCreate =
    allowed && session?.platform_permissions.includes('platform.private_ca.trust_domains.write')
  const [q, setQ] = useState<string>()
  const [page, setPage] = useState(1)
  const params = { page, page_size: 10, q, status: 'active' as const }
  const query = useQuery({
    queryKey: ['keylo', 'platform', 'trust-domains', scope, 'picker', params],
    queryFn: ({ signal }) =>
      readBusinessScope(
        () => keyloClient.listPlatformTrustDomains(params, signal),
        scope,
        '/platform/certificates/profiles',
      ),
    enabled: allowed,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  if (!allowed) {
    return null
  }
  return (
    <fieldset className="grid min-w-0 gap-2" disabled={disabled}>
      <legend className="mb-1 text-sm font-medium">{m.keylo_certificate_profiles_domain()}</legend>
      <TrustDomainSearch
        q={q}
        onSearch={(value) => {
          setQ(value)
          setPage(1)
        }}
      />
      {invalid && (
        <p role="alert" className="text-destructive text-sm">
          {m.keylo_certificate_profiles_select_domain()}
        </p>
      )}
      {inactive && (
        <p role="alert" className="text-destructive text-sm">
          {m.keylo_certificate_profiles_domain_inactive()}
        </p>
      )}
      {value && (
        <p className="text-sm wrap-anywhere">
          {m.keylo_certificate_profiles_select_domain()} · {value.name}
        </p>
      )}
      {query.isPending ? (
        <p role="status">{m.keylo_loading()}</p>
      ) : query.isError ? (
        <div className="grid justify-items-start gap-2">
          <ErrorNotice error={query.error} seconds={seconds} />
          <Button
            type="button"
            variant="outline"
            disabled={Boolean(seconds)}
            onClick={() => void query.refetch()}
          >
            {m.keylo_retry()}
          </Button>
        </div>
      ) : (
        <>
          <TrustDomainChoices items={query.data.items} value={value} onChange={onChange} />
          <Pagination
            pagination={query.data.pagination}
            onPageChange={setPage}
            disabled={query.isFetching}
          />
          {!q && !query.data.items.length && canCreate && (
            <a
              className="text-primary text-sm underline"
              href="/platform/certificates/trust-domains"
              target="_blank"
              rel="noreferrer"
            >
              {m.keylo_trust_domains_create()}
            </a>
          )}
        </>
      )}
    </fieldset>
  )
}
