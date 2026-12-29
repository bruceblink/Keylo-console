import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { m } from '@/paraglide/messages.js'
import { Search } from 'lucide-react'
import { useState } from 'react'

import { platformDirectoryParamsSchema, type PlatformDirectoryParams } from './contracts'

type Status = PlatformDirectoryParams['status']

export function IdentitySourceFilters({
  onChange,
}: {
  onChange: (query: string | undefined, status: Status) => void
}) {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<Status>()
  const [invalid, setInvalid] = useState(false)
  function apply(next: Status) {
    const parsed = platformDirectoryParamsSchema.shape.q.safeParse(search)
    if (!parsed.success && (search.trim() || /\p{Cc}/u.test(search))) {
      setInvalid(true)
      return
    }
    setInvalid(false)
    setStatus(next)
    onChange(parsed.success ? parsed.data : undefined, next)
  }
  return (
    <form
      className="border-border grid gap-3 border-b px-4 py-3 @md/list-panel:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] @md/list-panel:items-start"
      onSubmit={(event) => {
        event.preventDefault()
        apply(status)
      }}
    >
      <div className="grid min-w-0 gap-1.5">
        <label htmlFor="identity-source-search" className="text-sm font-medium">
          {m.keylo_identity_sources_search()}
        </label>
        <div className="flex min-w-0 gap-2">
          <Input
            id="identity-source-search"
            value={search}
            aria-invalid={invalid}
            aria-describedby={invalid ? 'identity-source-search-error' : undefined}
            onChange={(event) => {
              setSearch(event.target.value)
              setInvalid(false)
            }}
          />
          <Button type="submit" variant="outline" aria-label={m.keylo_identity_sources_search()}>
            <Search aria-hidden="true" />
          </Button>
        </div>
        {invalid && (
          <p id="identity-source-search-error" role="alert" className="text-destructive text-sm">
            {m.keylo_platform_accounts_search_invalid()}
          </p>
        )}
      </div>
      <div className="grid min-w-0 gap-1.5">
        <label htmlFor="identity-source-status" className="text-sm font-medium">
          {m.keylo_member_status()}
        </label>
        <select
          id="identity-source-status"
          className="border-input bg-background h-8 min-w-0 rounded-md border px-3 text-sm"
          value={status ?? ''}
          onChange={(event) =>
            apply(platformDirectoryParamsSchema.shape.status.parse(event.target.value || undefined))
          }
        >
          <option value="">{m.keylo_platform_accounts_all()}</option>
          <option value="active">{m.keylo_profile_enabled()}</option>
          <option value="disabled">{m.keylo_member_disabled()}</option>
        </select>
      </div>
      <Button
        type="button"
        variant="outline"
        className="justify-self-start @md/list-panel:mt-6"
        onClick={() => {
          setSearch('')
          setInvalid(false)
          setStatus(undefined)
          onChange(undefined, undefined)
        }}
      >
        {m.keylo_platform_accounts_reset()}
      </Button>
    </form>
  )
}
