import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { ChevronRight } from 'lucide-react'

import { type Department } from './department-contracts'
import { DepartmentBadge } from './department-detail'
import { ListBody, ListCell, ListHead, ListHeader, ListRow, ListTable } from './list-panel'

export function DepartmentsList({
  departments,
  onOpen,
}: {
  departments: Department[]
  onOpen: (department: Department, trigger: HTMLButtonElement) => void
}) {
  if (!departments.length) {
    return (
      <p className="text-muted-foreground py-16 text-center text-sm">
        {m.keylo_department_empty()}
      </p>
    )
  }
  return (
    <ListTable label={m.keylo_departments_page()}>
      <ListHeader>
        <ListRow>
          <ListHead className="min-w-40">{m.keylo_department_name()}</ListHead>
          <ListHead className="min-w-32">{m.keylo_department_code()}</ListHead>
          <ListHead className="min-w-32">{m.keylo_department_parent()}</ListHead>
          <ListHead>{m.keylo_department_status()}</ListHead>
          <ListHead>{m.keylo_department_children()}</ListHead>
        </ListRow>
      </ListHeader>
      <ListBody>
        {departments.map((department) => (
          <ListRow key={department.id}>
            <ListCell className="whitespace-normal">
              <Button
                type="button"
                variant="ghost"
                className="text-primary h-auto max-w-full justify-start px-0 text-start wrap-anywhere whitespace-normal hover:underline"
                onClick={(event) => onOpen(department, event.currentTarget)}
              >
                {department.name}
                <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
              </Button>
            </ListCell>
            <ListCell className="wrap-anywhere whitespace-normal">{department.code}</ListCell>
            <ListCell className="wrap-anywhere whitespace-normal">
              {department.parent_name ?? m.keylo_department_no_parent()}
            </ListCell>
            <ListCell>
              <DepartmentBadge status={department.status} />
            </ListCell>
            <ListCell className="tabular-nums">{department.child_count}</ListCell>
          </ListRow>
        ))}
      </ListBody>
    </ListTable>
  )
}
