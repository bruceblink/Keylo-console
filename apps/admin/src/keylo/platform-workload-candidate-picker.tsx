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
import type { PlatformWorkloadCandidate } from './platform-workload-create-contracts'
import { workloadPrincipalTypeLabels } from './platform-workload-identity-labels'
import { useKeylo } from './store'

/** 候选仅来自活动的平台主体目录。翻页和搜索保留已选主体。 */
export function WorkloadCandidatePicker({
  value,
  invalid,
  onChange,
}: {
  value?: PlatformWorkloadCandidate
  invalid: boolean
  onChange: (value: PlatformWorkloadCandidate) => void
}) {
  const scope = useKeylo((state) => state.scopeVersion)
  const [q, setQ] = useState<string>()
  const [page, setPage] = useState(1)
  const params = { page, page_size: 10, q }
  const query = useQuery({
    queryKey: ['keylo', 'platform', 'workload-identity-candidates', scope, params],
    queryFn: ({ signal }) =>
      readBusinessScope(
        () => keyloClient.listPlatformWorkloadIdentityCandidates(params, signal),
        scope,
        '/platform/certificates/workload-identities',
      ),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  return (
    <fieldset className="grid min-w-0 gap-2">
      <legend className="mb-1 text-sm font-medium">
        {m.keylo_workload_identities_principal()}
      </legend>
      <WorkloadCandidateSearch
        invalid={invalid}
        onSearch={(value) => {
          setQ(value)
          setPage(1)
        }}
      />
      {invalid && (
        <p role="alert" className="text-destructive text-sm">
          {m.keylo_workload_identities_select_candidate()}
        </p>
      )}
      {value && (
        <p className="text-sm wrap-anywhere">
          {m.keylo_workload_identities_principal()} · {value.display_name} · {value.principal_id}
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
          {query.data.items.length ? (
            <div className="border-border grid max-h-40 gap-1 overflow-y-auto rounded-lg border p-2">
              {query.data.items.map((item) => (
                <label
                  key={item.principal_id}
                  className="flex min-w-0 items-start gap-2 text-sm wrap-anywhere"
                >
                  <input
                    type="radio"
                    name="workload_create_candidate_choice"
                    checked={value?.principal_id === item.principal_id}
                    onChange={() => onChange(item)}
                  />
                  <span className="min-w-0">
                    {item.display_name} · {workloadPrincipalTypeLabels[item.principal_type]()} ·{' '}
                    {item.principal_id}
                  </span>
                </label>
              ))}
            </div>
          ) : (
            <p role="status" className="text-muted-foreground text-sm">
              {m.keylo_workload_identities_no_candidates()}
            </p>
          )}
          <Pagination
            pagination={query.data.pagination}
            onPageChange={setPage}
            disabled={query.isFetching}
          />
        </>
      )}
    </fieldset>
  )
}

function WorkloadCandidateSearch({
  invalid,
  onSearch,
}: {
  invalid: boolean
  onSearch: (q?: string) => void
}) {
  const [text, setText] = useState('')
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
            id="keylo-workload_create_candidate"
            type="search"
            className="flex-1"
            aria-label={m.keylo_workload_identities_candidate_search()}
            placeholder={m.keylo_workload_identities_candidate_search()}
            value={text}
            aria-invalid={badSearch || invalid}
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
          <Button type="button" variant="outline" onClick={search}>
            {m.keylo_applications_query()}
          </Button>
        </div>
        <Button
          type="button"
          variant="ghost"
          disabled={!text}
          onClick={() => {
            setText('')
            onSearch(undefined)
            setBadSearch(false)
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
