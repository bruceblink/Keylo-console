import { Input } from '@/components/ui/input'
import { m } from '@/paraglide/messages.js'

import {
  type Announcement,
  type AnnouncementStatus,
  type AnnouncementWrite,
} from './business-contracts'
import { BusinessField } from './business-ui'

export function statusLabel(status: AnnouncementStatus) {
  switch (status) {
    case 'draft':
      return m.business_draft()
    case 'published':
      return m.business_published()
    case 'withdrawn':
      return m.business_withdrawn()
    case 'archived':
      return m.business_archived()
  }
}

export function AnnouncementEditor({
  value,
  change,
}: {
  value: AnnouncementWrite
  change: (value: AnnouncementWrite) => void
}) {
  return (
    <div className="grid min-w-0 gap-4">
      <BusinessField id="announcement-title" label={m.business_title()}>
        <Input
          id="announcement-title"
          value={value.title}
          onChange={(event) => change({ ...value, title: event.target.value })}
        />
      </BusinessField>
      <BusinessField id="announcement-body" label={m.business_body()}>
        <textarea
          id="announcement-body"
          className="border-input bg-background min-h-32 rounded-md border p-3"
          value={value.body}
          onChange={(event) => change({ ...value, body: event.target.value })}
        />
      </BusinessField>
      <BusinessField id="announcement-audience" label={m.business_audience()}>
        <select
          id="announcement-audience"
          className="border-input bg-background h-10 rounded-md border px-3"
          value={value.audience}
          onChange={(event) =>
            change({ ...value, audience: event.target.value === 'managers' ? 'managers' : 'all' })
          }
        >
          <option value="all">{m.business_all()}</option>
          <option value="managers">{m.business_managers()}</option>
        </select>
      </BusinessField>
      {(['starts_at', 'ends_at'] as const).map((field) => (
        <BusinessField
          key={field}
          id={field}
          label={field === 'starts_at' ? m.business_start() : m.business_end()}
        >
          <Input
            id={field}
            value={value[field] ?? ''}
            placeholder="2026-12-26T12:00:00.000001Z"
            aria-describedby="announcement-time-hint"
            onChange={(event) => change({ ...value, [field]: event.target.value || null })}
          />
        </BusinessField>
      ))}
      <p id="announcement-time-hint" className="text-muted-foreground text-sm">
        {m.business_utc_hint()}
      </p>
    </div>
  )
}

export function AnnouncementContents({ value }: { value: Announcement }) {
  return (
    <dl className="grid min-w-0 gap-2 wrap-anywhere">
      <dt>{m.business_title()}</dt>
      <dd>{value.title}</dd>
      <dt>{m.business_body()}</dt>
      <dd className="whitespace-pre-wrap">{value.body}</dd>
      <dt>{m.business_audience()}</dt>
      <dd>{value.audience === 'all' ? m.business_all() : m.business_managers()}</dd>
      <dt>{m.business_status()}</dt>
      <dd>{statusLabel(value.status)}</dd>
      <dt>{m.business_start()}</dt>
      <dd>{value.starts_at ?? '—'}</dd>
      <dt>{m.business_end()}</dt>
      <dd>{value.ends_at ?? '—'}</dd>
    </dl>
  )
}
