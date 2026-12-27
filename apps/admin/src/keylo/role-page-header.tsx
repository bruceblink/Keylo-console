import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { Plus, RefreshCw } from 'lucide-react'
import type { RefObject } from 'react'

import { ListPanelToolbar } from './list-panel'
import { Can } from './org-access'
import { PageHeader } from './org-ui'

export function RolePageHeader({
  refreshing,
  mayCreate,
  createBlocked,
  createTrigger,
  onRefresh,
  onCreate,
}: {
  refreshing: boolean
  mayCreate: boolean
  createBlocked: boolean
  createTrigger: RefObject<HTMLButtonElement | null>
  onRefresh: () => void
  onCreate: () => void
}) {
  return (
    <ListPanelToolbar>
      <PageHeader
        compact
        title={m.keylo_roles_page()}
        description={m.keylo_roles_description()}
        actions={
          <>
            <Button variant="outline" disabled={refreshing} onClick={onRefresh}>
              <RefreshCw aria-hidden="true" />
              {m.keylo_data_refresh()}
            </Button>
            {mayCreate && (
              <Can permission="organization.roles.create">
                <Button
                  ref={createTrigger}
                  type="button"
                  disabled={createBlocked}
                  onClick={onCreate}
                >
                  <Plus aria-hidden="true" />
                  {m.keylo_role_create()}
                </Button>
              </Can>
            )}
          </>
        }
      />
    </ListPanelToolbar>
  )
}
