import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { Plus, RefreshCw } from 'lucide-react'

import { ListPanelToolbar } from './list-panel'
import { PageHeader } from './org-ui'

export function PlatformCaDirectoryHeader({
  title,
  description,
  refreshing,
  onRefresh,
  createLabel,
  onCreate,
  createBlocked,
}: {
  title: string
  description: string
  refreshing: boolean
  onRefresh: () => void
  createLabel: string
  onCreate?: (button: HTMLButtonElement) => void
  createBlocked: boolean
}) {
  return (
    <ListPanelToolbar>
      <PageHeader
        compact
        title={title}
        description={description}
        actions={
          <>
            <Button
              variant="outline"
              className="h-9 pointer-coarse:h-11"
              disabled={refreshing}
              onClick={onRefresh}
            >
              <RefreshCw aria-hidden="true" />
              {m.keylo_data_refresh()}
            </Button>
            {onCreate && (
              <Button
                className="h-9 pointer-coarse:h-11"
                disabled={createBlocked}
                onClick={(event) => onCreate(event.currentTarget)}
              >
                <Plus aria-hidden="true" />
                {createLabel}
              </Button>
            )}
          </>
        }
      />
    </ListPanelToolbar>
  )
}
