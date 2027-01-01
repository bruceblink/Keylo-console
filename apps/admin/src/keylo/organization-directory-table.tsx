import './organization-directory-table.css'

import { type ReactNode } from 'react'

/** 组织目录在窄屏重排同一张表，保留原有操作和键盘焦点。 */
export function OrganizationDirectoryTable({ children }: { children: ReactNode }) {
  return <div className="organization-directory-table">{children}</div>
}
