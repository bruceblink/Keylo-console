import { Button } from '@/components/ui/button'
import { DialogFooter } from '@/components/ui/dialog'
import { m } from '@/paraglide/messages.js'
import { useEffect, useRef } from 'react'

import { BusinessWriteNotice } from './business-write'
import type { RoleEditWriter, useRoleEditState } from './role-edit-state'
import { RoleEditSummary } from './role-edit-summary'

export function RoleEditReview({
  form,
  writer,
}: {
  form: ReturnType<typeof useRoleEditState>
  writer: RoleEditWriter
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    heading.current?.focus()
  }, [])
  return (
    <div className="grid min-w-0 gap-4">
      <h2
        ref={heading}
        tabIndex={-1}
        className="focus-visible:outline-muted-foreground w-fit max-w-full text-base font-semibold outline-none focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-solid"
      >
        {m.keylo_role_edit_review_title()}
      </h2>
      <div className="content-indent">
        <RoleEditSummary
          before={form.base.data.role}
          after={{ name: form.draft.name.trim(), permissions: form.draft.permissions }}
          members={form.base.data.direct_member_count}
        />
      </div>
      <p className="text-muted-foreground text-sm">{m.keylo_role_edit_impact()}</p>
      <BusinessWriteNotice writer={writer} />
      <DialogFooter>
        <Button type="button" variant="outline" disabled={writer.feedback.busy} onClick={form.back}>
          {m.keylo_role_edit_back()}
        </Button>
        <Button type="button" disabled={form.busy} onClick={form.save}>
          {m.keylo_role_edit_save()}
        </Button>
      </DialogFooter>
    </div>
  )
}
