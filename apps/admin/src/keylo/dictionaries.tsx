import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { Download, Upload } from 'lucide-react'
import { useState } from 'react'

import { type BusinessScope } from './business-access'
import { dictionarySchema, type Dictionary } from './business-contracts'
import {
  BusinessDetailButton,
  BusinessEditButton,
  BusinessDialog,
  BusinessPage,
  BusinessRefreshButton,
  BusinessTable,
  useBusinessAccess,
  useBusinessDetail,
  useBusinessDetailAction,
  useBusinessList,
} from './business-ui'
import { BusinessWriteNotice, useBusinessWrite } from './business-write'
import { keyloClient } from './client'
import { DictionaryDeleteActions, useDictionaryDeletion } from './dictionary-deletion'
import { DictionaryContents, DictionaryEditor } from './dictionary-editor'
import { DictionaryListFilters, type DictionaryFilters } from './dictionary-list-filters'
import { DictionaryTransferDialog } from './dictionary-transfer'
import { ErrorNotice } from './feedback'
import { ListStatus } from './list-panel'
import { useOrgAccess } from './org-access'
import { useKeylo } from './store'
import { useTransferAccess } from './transfer-ui'

const emptyDictionary = (): Dictionary => ({
  code: '',
  name: '',
  enabled: true,
  is_public: false,
  items: [],
})

function DictionaryLatest({
  latest,
  accept,
}: {
  latest: { data: Dictionary; etag: string }
  accept: () => void
}) {
  return (
    <div className="grid gap-2">
      <p>{m.business_latest()}</p>
      <DictionaryContents value={latest.data} />
      <Button variant="outline" onClick={accept}>
        {m.business_confirm()}
      </Button>
    </div>
  )
}

function useDictionaryPreview(scope: BusinessScope, code: string | undefined, enabled: boolean) {
  const { handleError } = useOrgAccess()
  return useQuery({
    queryKey: [
      'keylo',
      'business',
      scope.type,
      scope.type === 'organization' ? scope.organizationId : '',
      'dictionary-preview',
      code,
    ],
    enabled: enabled && Boolean(code),
    queryFn: async ({ signal }) => {
      if (!code) {
        throw new Error('缺少字典编码')
      }
      try {
        return scope.type === 'platform'
          ? await keyloClient.getPublicDictionary(code, signal)
          : await keyloClient.getPublishedOrganizationDictionary(scope.organizationId, code, signal)
      } catch (error) {
        if (!signal.aborted) {
          await handleError(error)
        }
        throw error
      }
    },
  })
}

type DictionaryMode = 'detail' | 'edit' | 'create' | 'preview'

function useDictionaryQueries(
  scope: BusinessScope,
  code: string | undefined,
  mode: DictionaryMode | undefined,
  filters: DictionaryFilters,
  setCode: (code: string | undefined) => void,
  setMode: (mode: DictionaryMode | undefined) => void,
  canDelete: boolean,
) {
  const list = useBusinessList(
    scope,
    'dictionaries',
    (page, signal) => {
      const params = { ...filters, page, page_size: 20 }
      return scope.type === 'platform'
        ? keyloClient.listPlatformDictionaries(params, signal)
        : keyloClient.listOrganizationDictionaries(scope.organizationId, params, signal)
    },
    [filters],
  )
  const detail = useBusinessDetail(scope, 'dictionaries', code, (id, signal) =>
    scope.type === 'platform'
      ? keyloClient.getPlatformDictionary(id, signal)
      : keyloClient.getOrganizationDictionary(scope.organizationId, id, signal),
  )
  const editAction = useBusinessDetailAction(scope, 'dictionaries', (id, signal) =>
    scope.type === 'platform'
      ? keyloClient.getPlatformDictionary(id, signal)
      : keyloClient.getOrganizationDictionary(scope.organizationId, id, signal),
  )
  const preview = useDictionaryPreview(scope, code, mode === 'preview')
  const deletion = useDictionaryDeletion({
    scope,
    code,
    setCode,
    close: () => setMode(undefined),
    list,
    detail,
    canDelete,
  })
  return { list, detail, editAction, preview, deletion }
}

function useDictionariesPage(scope: BusinessScope) {
  const access = useBusinessAccess(scope, 'dictionaries')
  const writer = useBusinessWrite(scope, 'dictionaries')
  const [code, setCode] = useState<string>()
  const [mode, setMode] = useState<DictionaryMode>()
  const [draft, setDraft] = useState<Dictionary>(emptyDictionary)
  const [etag, setEtag] = useState('')
  const [latest, setLatest] = useState<{ data: Dictionary; etag: string }>()
  const [invalid, setInvalid] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [filters, setFilters] = useState<DictionaryFilters>({})
  const canDelete = access.can('read') && access.can('delete')
  const { list, detail, editAction, preview, deletion } = useDictionaryQueries(
    scope,
    code,
    mode,
    filters,
    setCode,
    setMode,
    canDelete,
  )
  function close() {
    if (writer.feedback.busy || deletion.writer.feedback.busy) {
      return
    }
    setMode(undefined)
    setCode(undefined)
    setConfirm(false)
    setInvalid(false)
    setLatest(undefined)
    writer.feedback.clear()
    deletion.reset()
  }
  function edit(record = detail.data) {
    if (!record) {
      return
    }
    setDraft(record.data)
    setEtag(record.etag)
    setMode('edit')
  }
  function save() {
    if (mode === 'edit' && !etag) {
      return
    }
    const parsed = dictionarySchema.safeParse(draft)
    if (!parsed.success) {
      setInvalid(true)
      return
    }
    const body = parsed.data
    setConfirm(false)
    writer.submit(
      (id, proof) => {
        if (mode === 'create') {
          return scope.type === 'platform'
            ? keyloClient.createPlatformDictionary(body, id, proof)
            : keyloClient.createOrganizationDictionary(scope.organizationId, body, id, proof)
        }
        return scope.type === 'platform'
          ? keyloClient.replacePlatformDictionary(body.code, body, etag, id, proof)
          : keyloClient.replaceOrganizationDictionary(
              scope.organizationId,
              body.code,
              body,
              etag,
              id,
              proof,
            )
      },
      {
        onSuccess: () => {
          setMode(undefined)
          setCode(undefined)
          setConfirm(false)
        },
        onVerification: () => setConfirm(false),
        onConflict: async () => {
          setEtag('')
          await reloadLatest()
          setConfirm(false)
        },
      },
    )
  }
  async function reloadLatest() {
    const result = await detail.refetch()
    setLatest(result.isSuccess ? result.data : undefined)
  }
  return {
    access,
    writer,
    code,
    setCode,
    mode,
    setMode,
    draft,
    setDraft,
    etag,
    setEtag,
    latest,
    setLatest,
    invalid,
    setInvalid,
    confirm,
    setConfirm,
    list,
    filters,
    setFilters,
    detail,
    editAction,
    preview,
    deletion,
    canDelete,
    close,
    edit,
    save,
    reloadLatest,
  }
}

export function DictionariesPage({ scope }: { scope: BusinessScope }) {
  const version = useKeylo((state) => state.scopeVersion)
  const key = scope.type === 'organization' ? scope.organizationId : 'platform'
  return <ScopedDictionariesPage key={`${key}:${version}`} scope={scope} />
}

function ScopedDictionariesPage({ scope }: { scope: BusinessScope }) {
  const model = useDictionariesPage(scope)
  const [transfer, setTransfer] = useState<{ code: string; kind: 'import' | 'export' }>()
  const {
    access,
    writer,
    setCode,
    setMode,
    setDraft,
    setInvalid,
    setLatest,
    mode,
    list,
    filters,
    setFilters,
  } = model
  return (
    <BusinessPage
      title={m.business_dictionaries()}
      description={m.business_dictionary_intro()}
      actions={
        <div className="flex flex-wrap gap-2">
          <BusinessRefreshButton
            busy={list.query.isFetching}
            onRefresh={() => void list.query.refetch()}
          />
          {access.can('write') && (
            <Button
              onClick={() => {
                setCode(undefined)
                setDraft(emptyDictionary())
                setInvalid(false)
                setLatest(undefined)
                setMode('create')
              }}
            >
              {m.business_create()}
            </Button>
          )}
        </div>
      }
    >
      {!mode && <BusinessWriteNotice writer={writer} />}
      {!mode && <BusinessWriteNotice writer={model.deletion.writer} />}
      <ErrorNotice error={model.editAction.feedback.error} />
      <DictionaryListFilters
        filters={filters}
        onChange={(next) => {
          setFilters(next)
          list.setPage(1)
        }}
      />
      <DictionaryRows
        model={model}
        scope={scope}
        transfer={(code, kind) => setTransfer({ code, kind })}
      />
      <DictionaryDialog
        model={model}
        scope={scope}
        transfer={(code, kind) => {
          model.close()
          setTransfer({ code, kind })
        }}
      />
      {transfer && scope.type === 'organization' && (
        <DictionaryTransferDialog
          scope={scope}
          code={transfer.code}
          kind={transfer.kind}
          close={() => setTransfer(undefined)}
        />
      )}
    </BusinessPage>
  )
}

function DictionaryRows({
  model,
  scope,
  transfer,
}: {
  model: ReturnType<typeof useDictionariesPage>
  scope: BusinessScope
  transfer: (code: string, kind: 'import' | 'export') => void
}) {
  const transferAccess = useTransferAccess(scope)
  const { access, list, setCode, setMode } = model
  return (
    <>
      <BusinessTable
        list={list}
        compact="dictionaries"
        columns={[
          {
            title: m.business_code(),
            render: (item) => (
              <span className="business-table-key" title={item.code}>
                {item.code}
              </span>
            ),
          },
          { title: m.business_name(), render: (item) => item.name },
          {
            title: m.business_status(),
            render: (item) => (
              <div className="flex flex-wrap gap-1.5">
                <ListStatus tone={item.enabled ? 'success' : 'neutral'}>
                  {m.business_enabled()} {item.enabled ? '✓' : '–'}
                </ListStatus>
                <ListStatus>
                  {m.business_public()} {item.is_public ? '✓' : '–'}
                </ListStatus>
              </div>
            ),
          },
        ]}
        actions={(item) => (
          <>
            <BusinessDetailButton
              onClick={() => {
                setCode(item.code)
                setMode('detail')
              }}
            />
            {access.can('write') && (
              <BusinessEditButton
                disabled={model.editAction.feedback.busy}
                onClick={() =>
                  model.editAction.open(item.code, (record) => {
                    setCode(item.code)
                    model.edit(record)
                  })
                }
              />
            )}
            {scope.type === 'organization' && transferAccess.exportAllowed && (
              <Button
                variant="outline"
                data-business-action
                onClick={() => transfer(item.code, 'export')}
              >
                <Download aria-hidden="true" />
                <span className="@max-[36rem]/list-panel:sr-only">{m.keylo_transfer_export()}</span>
              </Button>
            )}
            {scope.type === 'organization' && transferAccess.importAllowed && (
              <Button
                variant="outline"
                data-business-action
                onClick={() => transfer(item.code, 'import')}
              >
                <Upload aria-hidden="true" />
                <span className="@max-[36rem]/list-panel:sr-only">{m.keylo_transfer_import()}</span>
              </Button>
            )}
          </>
        )}
      />
    </>
  )
}

function DictionaryDetail({
  model,
  scope,
  transfer,
}: {
  model: ReturnType<typeof useDictionariesPage>
  scope: BusinessScope
  transfer: (code: string, kind: 'import' | 'export') => void
}) {
  const transferAccess = useTransferAccess(scope)
  const { mode, detail, deletion, access, edit, setMode, canDelete } = model
  return (
    <>
      {mode === 'detail' && (
        <>
          {detail.isPending && <p role="status">{m.keylo_loading()}</p>}
          <ErrorNotice error={detail.error} />
          {detail.data && (
            <>
              <DictionaryContents value={deletion.confirmation?.data ?? detail.data.data} />
              {!deletion.confirmation && (
                <div className="flex flex-wrap gap-2">
                  {access.can('write') && (
                    <Button onClick={() => edit()}>{m.business_edit()}</Button>
                  )}
                  {scope.type === 'organization' && transferAccess.exportAllowed && (
                    <Button
                      variant="outline"
                      onClick={() => transfer(detail.data!.data.code, 'export')}
                    >
                      {m.keylo_transfer_export()}
                    </Button>
                  )}
                  {scope.type === 'organization' && transferAccess.importAllowed && (
                    <Button
                      variant="outline"
                      onClick={() => transfer(detail.data!.data.code, 'import')}
                    >
                      {m.keylo_transfer_import()}
                    </Button>
                  )}
                  {(scope.type === 'organization' ||
                    (detail.data.data.enabled && detail.data.data.is_public)) && (
                    <Button variant="outline" onClick={() => setMode('preview')}>
                      {m.business_preview()}
                    </Button>
                  )}
                </div>
              )}
              <DictionaryDeleteActions
                deletion={deletion}
                enabled={detail.data.data.enabled}
                canDelete={canDelete}
                fetching={detail.isFetching}
              />
            </>
          )}
        </>
      )}
    </>
  )
}

function DictionaryDialog({
  model,
  scope,
  transfer,
}: {
  model: ReturnType<typeof useDictionariesPage>
  scope: BusinessScope
  transfer: (code: string, kind: 'import' | 'export') => void
}) {
  const {
    writer,
    mode,
    draft,
    setDraft,
    setEtag,
    latest,
    setLatest,
    invalid,
    setInvalid,
    confirm,
    setConfirm,
    detail,
    preview,
    close,
    save,
    deletion,
    setMode,
  } = model
  const editing = mode === 'edit' || mode === 'create'
  return (
    <BusinessDialog
      open={Boolean(mode) && !writer.verifying && !deletion.writer.verifying}
      onClose={close}
      title={
        editing
          ? m.business_edit()
          : mode === 'preview'
            ? m.business_preview()
            : m.business_dictionary()
      }
    >
      <BusinessWriteNotice writer={writer} />
      <BusinessWriteNotice writer={deletion.writer} />
      <DictionaryDetail model={model} scope={scope} transfer={transfer} />
      {mode === 'preview' && (
        <>
          {preview.isPending && <p role="status">{m.keylo_loading()}</p>}
          <ErrorNotice error={preview.error} />
          {preview.data && <DictionaryContents value={preview.data} />}
          <Button variant="outline" onClick={() => setMode('detail')}>
            {m.keylo_back()}
          </Button>
        </>
      )}
      {editing && (
        <>
          {mode === 'edit' && !model.etag && !latest && (
            <ErrorNotice error={detail.error} onRetry={() => void model.reloadLatest()} />
          )}
          <DictionaryEditor
            value={draft}
            creating={mode === 'create'}
            change={(value) => {
              setDraft(value)
              setConfirm(false)
              setInvalid(false)
            }}
          />
          {invalid && <p role="alert">{m.business_invalid()}</p>}
          {latest && (
            <DictionaryLatest
              latest={latest}
              accept={() => {
                setEtag(latest.etag)
                setLatest(undefined)
              }}
            />
          )}
          {confirm ? (
            <Button
              disabled={
                writer.feedback.busy ||
                writer.blocked ||
                Boolean(latest) ||
                (mode === 'edit' && !model.etag)
              }
              onClick={save}
            >
              {m.business_confirm()}
            </Button>
          ) : (
            <Button
              disabled={
                writer.feedback.busy ||
                writer.blocked ||
                Boolean(latest) ||
                (mode === 'edit' && !model.etag)
              }
              onClick={() => {
                const valid = dictionarySchema.safeParse(draft).success
                setInvalid(!valid)
                if (valid) {
                  setConfirm(true)
                }
              }}
            >
              {m.business_save()}
            </Button>
          )}
        </>
      )}
    </BusinessDialog>
  )
}
