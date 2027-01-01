import { type ReactNode } from 'react'

/** 组织目录在窄屏重排同一张表，保留原有操作和键盘焦点。 */
export function OrganizationDirectoryTable({
  children,
  kind,
}: {
  children: ReactNode
  kind: 'roles' | 'members'
}) {
  return (
    <div className="min-w-0" data-directory-table={kind}>
      {children}
    </div>
  )
}
