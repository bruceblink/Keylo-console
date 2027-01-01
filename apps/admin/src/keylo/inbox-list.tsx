import './business-table.css'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatDateTime } from '@/lib/format-date'
import { m } from '@/paraglide/messages.js'
import { Star } from 'lucide-react'
import { useState, type ReactNode } from 'react'

import { inboxQuerySchema, type InboxMessage, type InboxQuery } from './inbox-contracts'
import {
  ListBody,
  ListCell,
  ListFilterSelect,
  ListHead,
  ListHeader,
  ListRow,
  ListStatus,
  ListTable,
} from './list-panel'

export function inboxScopeLabel(scope: InboxMessage['scope']) {
  return scope === 'platform' ? m.keylo_inbox_platform() : m.keylo_inbox_organization()
}

export function inboxDate(date: string) {
  return formatDateTime(date, Intl.DateTimeFormat().resolvedOptions().timeZone)
}

type Filters = Omit<InboxQuery, 'page' | 'page_size'>

/** 查询词仅在提交时生效。切换筛选条件时回到第一页。 */
export function InboxFilters({
  filters,
  onChange,
}: {
  filters: Filters
  onChange: (filters: Filters) => void
}) {
  const [search, setSearch] = useState(filters.q ?? '')
  const [invalid, setInvalid] = useState(false)
  return (
    <form
      aria-label={m.keylo_inbox_search()}
      onSubmit={(event) => {
        event.preventDefault()
        const q = search.trim()
        if (q && !inboxQuerySchema.shape.q.safeParse(q).success) {
          setInvalid(true)
          return
        }
        setInvalid(false)
        onChange({ ...filters, q: q || undefined })
      }}
      className="border-border flex min-w-0 flex-wrap items-end gap-3 border-b px-4 py-3"
    >
      <div className="grid min-w-0 flex-1 basis-48 gap-1.5">
        <label htmlFor="inbox-search" className="text-sm font-medium">
          {m.keylo_inbox_search()}
        </label>
        <Input
          id="inbox-search"
          value={search}
          aria-invalid={invalid}
          aria-describedby={invalid ? 'inbox-search-error' : undefined}
          onChange={(event) => setSearch(event.target.value)}
        />
        {invalid && (
          <p id="inbox-search-error" role="alert" className="text-destructive text-xs">
            {m.keylo_inbox_search_hint()}
          </p>
        )}
      </div>
      <Button type="submit" variant="outline">
        {m.keylo_inbox_search()}
      </Button>
      <label className="grid min-w-0 gap-1.5 text-sm font-medium">
        {m.keylo_inbox_status()}
        <ListFilterSelect
          value={filters.status ?? ''}
          onChange={(event) =>
            onChange({
              ...filters,
              status:
                event.target.value === 'read'
                  ? 'read'
                  : event.target.value === 'unread'
                    ? 'unread'
                    : undefined,
            })
          }
        >
          <option value="">{m.keylo_inbox_all()}</option>
          <option value="read">{m.keylo_inbox_read()}</option>
          <option value="unread">{m.keylo_inbox_unread()}</option>
        </ListFilterSelect>
      </label>
      <label className="grid min-w-0 gap-1.5 text-sm font-medium">
        {m.keylo_inbox_scope()}
        <ListFilterSelect
          value={filters.scope ?? ''}
          onChange={(event) =>
            onChange({
              ...filters,
              scope:
                event.target.value === 'platform'
                  ? 'platform'
                  : event.target.value === 'organization'
                    ? 'organization'
                    : undefined,
            })
          }
        >
          <option value="">{m.keylo_inbox_all()}</option>
          <option value="platform">{m.keylo_inbox_platform()}</option>
          <option value="organization">{m.keylo_inbox_organization()}</option>
        </ListFilterSelect>
      </label>
      <label className="grid min-w-0 gap-1.5 text-sm font-medium">
        {m.keylo_inbox_star_filter()}
        <ListFilterSelect
          value={filters.starred === undefined ? '' : String(filters.starred)}
          onChange={(event) =>
            onChange({
              ...filters,
              starred:
                event.target.value === 'true'
                  ? true
                  : event.target.value === 'false'
                    ? false
                    : undefined,
            })
          }
        >
          <option value="">{m.keylo_inbox_all()}</option>
          <option value="true">{m.keylo_inbox_starred()}</option>
          <option value="false">{m.keylo_inbox_unstarred()}</option>
        </ListFilterSelect>
      </label>
    </form>
  )
}

function InboxCell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ListCell className="wrap-anywhere whitespace-normal">
      <span className="business-table-label" aria-hidden="true">
        {label}
      </span>
      <div className="business-table-value">{children}</div>
    </ListCell>
  )
}

/** 打开消息不会改变已读状态。窄屏按字段展示每条消息。 */
export function InboxList({
  items,
  onOpen,
}: {
  items: InboxMessage[]
  onOpen: (id: string, trigger: HTMLButtonElement) => void
}) {
  return (
    <div className="business-table">
      <ListTable label={m.keylo_inbox_title()}>
        <ListHeader>
          <ListRow>
            <ListHead>{m.keylo_inbox_view()}</ListHead>
            <ListHead>{m.keylo_inbox_scope()}</ListHead>
            <ListHead>{m.keylo_inbox_published()}</ListHead>
            <ListHead>{m.keylo_inbox_status()}</ListHead>
            <ListHead>{m.keylo_inbox_star_filter()}</ListHead>
          </ListRow>
        </ListHeader>
        <ListBody>
          {items.map((item) => (
            <ListRow key={item.id}>
              <InboxCell label={m.keylo_inbox_view()}>
                <Button
                  type="button"
                  variant="ghost"
                  className="h-auto max-w-96 justify-start px-0 text-left wrap-anywhere whitespace-normal"
                  aria-label={m.keylo_inbox_view() + ' ' + item.title}
                  onClick={(event) => onOpen(item.id, event.currentTarget)}
                >
                  {item.title}
                </Button>
              </InboxCell>
              <InboxCell label={m.keylo_inbox_scope()}>{inboxScopeLabel(item.scope)}</InboxCell>
              <InboxCell label={m.keylo_inbox_published()}>
                <span className="tabular-nums">{inboxDate(item.published_at)}</span>
              </InboxCell>
              <InboxCell label={m.keylo_inbox_status()}>
                <ListStatus tone={item.read_at ? 'neutral' : 'success'}>
                  {item.read_at ? m.keylo_inbox_read() : m.keylo_inbox_unread()}
                </ListStatus>
              </InboxCell>
              <InboxCell label={m.keylo_inbox_star_filter()}>
                <span className="inline-flex items-center gap-1.5">
                  {item.starred && <Star aria-hidden="true" className="size-4 fill-current" />}
                  {item.starred ? m.keylo_inbox_starred() : m.keylo_inbox_unstarred()}
                </span>
              </InboxCell>
            </ListRow>
          ))}
        </ListBody>
      </ListTable>
    </div>
  )
}
