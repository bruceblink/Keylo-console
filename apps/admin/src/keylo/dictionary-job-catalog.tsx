import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { type BusinessScope } from './business-access'
import { BusinessDialog } from './business-ui'
import { businessKey } from './business-write'
import { keyloClient } from './client'
import { ErrorNotice } from './feedback'
import { useOrgAccess } from './org-access'
import { useKeylo } from './store'
import { jobKindLabel } from './transfer-ui'

export function DictionaryJobCatalog({ scope, org }: { scope: BusinessScope; org: string }) {
  const [open, setOpen] = useState(false)
  const version = useKeylo((state) => state.scopeVersion)
  const { handleError } = useOrgAccess()
  const catalog = useQuery({
    queryKey: [...businessKey(scope, 'jobs'), version, 'catalog'],
    enabled: open,
    staleTime: 0,
    queryFn: async ({ signal }) => {
      try {
        return await keyloClient.getOrganizationJobCatalog(org, signal)
      } catch (error) {
        if (!signal.aborted) {
          await handleError(error)
        }
        throw error
      }
    },
  })
  const data = catalog.isSuccess && !catalog.isFetching ? catalog.data : undefined
  const exportJob = data?.dictionary_csv_export
  const importJob = data?.dictionary_csv_import
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        {m.keylo_job_catalog()}
      </Button>
      <BusinessDialog open={open} onClose={() => setOpen(false)} title={m.keylo_job_catalog()}>
        {(catalog.isPending || catalog.isFetching) && <p role="status">{m.keylo_loading()}</p>}
        {catalog.isError && !catalog.isFetching && (
          <>
            <ErrorNotice error={catalog.error} />
            <Button type="button" variant="outline" onClick={() => void catalog.refetch()}>
              {m.keylo_retry()}
            </Button>
          </>
        )}
        {data && (
          <ul className="grid gap-3 text-sm">
            {exportJob && (
              <li className="border-border space-y-1 rounded-lg border p-3">
                <h3 className="text-base font-semibold">{jobKindLabel('dictionary_csv_export')}</h3>
                <div className="content-indent text-muted-foreground space-y-1">
                  <p>
                    {exportJob.can_create
                      ? m.keylo_job_catalog_can_create()
                      : m.keylo_job_catalog_cannot_create()}
                  </p>
                  <p>{m.keylo_job_catalog_export_retention()}</p>
                  <p>
                    {exportJob.can_delete_result
                      ? m.keylo_job_catalog_can_delete_result()
                      : m.keylo_job_catalog_cannot_delete_result()}
                  </p>
                </div>
              </li>
            )}
            {importJob && (
              <li className="border-border space-y-1 rounded-lg border p-3">
                <h3 className="text-base font-semibold">{jobKindLabel('dictionary_csv_import')}</h3>
                <div className="content-indent text-muted-foreground space-y-1">
                  <p>
                    {importJob.can_create
                      ? m.keylo_job_catalog_can_create()
                      : m.keylo_job_catalog_cannot_create()}
                  </p>
                  <p>{m.keylo_job_catalog_import_retention()}</p>
                </div>
              </li>
            )}
          </ul>
        )}
      </BusinessDialog>
    </>
  )
}
