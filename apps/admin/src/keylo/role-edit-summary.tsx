import { m } from '@/paraglide/messages.js'

import type { OrganizationPermission } from './contracts'
import { permissionLabel } from './org-ui'

type RoleValues = { name: string; permissions: OrganizationPermission[] }

function PermissionList({ items }: { items: OrganizationPermission[] }) {
  return items.length ? (
    <ul className="grid min-w-0 gap-1">
      {items.map((permission) => (
        <li key={permission} className="wrap-anywhere">
          {permissionLabel(permission)}
        </li>
      ))}
    </ul>
  ) : (
    <span className="text-muted-foreground">{m.keylo_role_edit_none()}</span>
  )
}

/** 同时用于保存前核对和版本变化提示。 */
export function RoleEditSummary({
  before,
  after,
  members,
}: {
  before: RoleValues
  after: RoleValues
  members: number
}) {
  return (
    <dl className="grid min-w-0 gap-3">
      <div className="grid min-w-0 gap-1">
        <dt className="text-muted-foreground">{m.keylo_role_edit_old_name()}</dt>
        <dd className="font-medium wrap-anywhere">{before.name}</dd>
      </div>
      <div className="grid min-w-0 gap-1">
        <dt className="text-muted-foreground">{m.keylo_role_edit_new_name()}</dt>
        <dd className="font-medium wrap-anywhere">{after.name}</dd>
      </div>
      <div className="grid min-w-0 gap-1">
        <dt className="text-muted-foreground">{m.keylo_role_edit_added()}</dt>
        <dd>
          <PermissionList
            items={after.permissions.filter((p) => !before.permissions.includes(p))}
          />
        </dd>
      </div>
      <div className="grid min-w-0 gap-1">
        <dt className="text-muted-foreground">{m.keylo_role_edit_removed()}</dt>
        <dd>
          <PermissionList
            items={before.permissions.filter((p) => !after.permissions.includes(p))}
          />
        </dd>
      </div>
      <div className="flex flex-wrap justify-between gap-2">
        <dt className="text-muted-foreground">{m.keylo_role_edit_members()}</dt>
        <dd className="font-medium tabular-nums">{members}</dd>
      </div>
    </dl>
  )
}
