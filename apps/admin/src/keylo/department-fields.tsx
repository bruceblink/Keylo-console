import { m } from '@/paraglide/messages.js'

import { DepartmentParentPicker } from './department-parent-picker'
import { Field } from './feedback'

export function DepartmentFields({
  organizationId,
  exclude,
  code,
  name,
  parentId,
  parentName,
  sort,
  disabled,
  onCode,
  onName,
  onParent,
  onSort,
}: {
  organizationId: string
  exclude?: string
  code: string
  name: string
  parentId: string | null
  parentName: string | null
  sort: string
  disabled: boolean
  onCode: (value: string) => void
  onName: (value: string) => void
  onParent: (id: string | null, name: string | null) => void
  onSort: (value: string) => void
}) {
  return (
    <>
      <Field
        name="department_code"
        label={m.keylo_department_code()}
        value={code}
        required
        disabled={disabled}
        onChange={(event) => onCode(event.target.value)}
      />
      <Field
        name="department_name"
        label={m.keylo_department_name()}
        value={name}
        required
        disabled={disabled}
        onChange={(event) => onName(event.target.value)}
      />
      <DepartmentParentPicker
        organizationId={organizationId}
        exclude={exclude}
        value={parentId}
        name={parentName}
        disabled={disabled}
        onChange={onParent}
      />
      <Field
        name="department_sort"
        label={m.keylo_department_sort()}
        type="text"
        inputMode="numeric"
        value={sort}
        disabled={disabled}
        required
        onChange={(event) => onSort(event.target.value)}
      />
    </>
  )
}
