import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { type BusinessScope } from './business-access'
import {
  dictionaryQuerySchema,
  dictionarySchema,
  type Dictionary,
  type DictionaryQuery,
} from './business-contracts'
import {
  BusinessDetailButton,
  BusinessDialog,
  BusinessPage,
  BusinessTable,
  useBusinessAccess,
  useBusinessDetail,
  useBusinessList,
} from './business-ui'
import { BusinessWriteNotice, useBusinessWrite } from './business-write'
import { keyloClient } from './client'
import { DictionaryDeleteActions, useDictionaryDeletion } from './dictionary-deletion'
import { DictionaryContents, DictionaryEditor } from './dictionary-editor'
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

type DictionaryFilters = Pick<DictionaryQuery, 'q' | 'enabled' | 'is_public'>

const dictionarySelectClass =
  'border-input bg-background focus-visible:ring-ring h-9 rounded-md border px-3 text-sm focus-visible:ring-2 focus-visible:outline-none'

function DictionaryListFilters({
  filters,
  onChange,
}: {
  filters: DictionaryFilters
  onChange: (filters: DictionaryFilters) => void
}) {
  const [search, setSearch] = useState(filters.q ?? '')
  const [invalid, setInvalid] = useState(false)
  return (
    <form
      aria-label={m.business_dictionary_search()}
      onSubmit={(event) => {
        event.preventDefault()
        const q = search.trim()
        if (q && !dictionaryQuerySchema.shape.q.safeParse(q).success) {
          setInvalid(true)
          return
        }
        setInvalid(false)
        onChange({ ...filters, q: q || undefined })
      }}
      className="border-border flex flex-wrap items-end gap-3 border-b px-4 py-3"
    >
      <div className="grid min-w-0 flex-1 basis-48 gap-1.5">
        <label htmlFor="dictionary-list-search" className="text-sm font-medium">
          {m.business_dictionary_search()}
        </label>
        <Input
          id="dictionary-list-search"
          value={search}
          aria-invalid={invalid}
          aria-describedby={invalid ? 'dictionary-list-search-error' : undefined}
          onChange={(event) => setSearch(event.target.value)}
        />
        {invalid && (
          <p id="dictionary-list-search-error" role="alert" className="text-destructive text-xs">
            {m.business_dictionary_search_hint()}
          </p>
        )}
      </div>
      <Button type="submit" variant="outline">
        {m.business_dictionary_search()}
      </Button>
      <label className="grid gap-1.5 text-sm font-medium">
        {m.business_dictionary_enabled_filter()}
        <select
          className={dictionarySelectClass}
          value={filters.enabled === undefined ? '' : String(filters.enabled)}
          onChange={(event) =>
            onChange({
              ...filters,
              enabled: event.target.value === '' ? undefined : event.target.value === 'true',
            })
          }
        >
          <option value="">{m.business_filter_all()}</option>
          <option value="true">{m.business_filter_enabled()}</option>
          <option value="false">{m.business_filter_disabled()}</option>
        </select>
      </label>
      <label className="grid gap-1.5 text-sm font-medium">
        {m.business_dictionary_public_filter()}
        <select
          className={dictionarySelectClass}
          value={filters.is_public === undefined ? '' : String(filters.is_public)}
          onChange={(event) =>
            onChange({
              ...filters,
              is_public: event.target.value === '' ? undefined : event.target.value === 'true',
            })
          }
        >
          <option value="">{m.business_filter_all()}</option>
          <option value="true">{m.business_filter_public()}</option>
          <option value="false">{m.business_filter_private()}</option>
        </select>
      </label>
      {(filters.q !== undefined ||
        filters.enabled !== undefined ||
        filters.is_public !== undefined) && (
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setSearch('')
            setInvalid(false)
            onChange({})
          }}
        >
          {m.business_filter_reset()}
        </Button>
      )}
    </form>
  )
}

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

function useDictionariesPage(scope: BusinessScope) {
  const access = useBusinessAccess(scope, 'dictionaries')
  const writer = useBusinessWrite(scope, 'dictionaries')
  const [code, setCode] = useState<string>()
  const [mode, setMode] = useState<'detail' | 'edit' | 'create' | 'preview'>()
  const [draft, setDraft] = useState<Dictionary>(emptyDictionary)
  const [etag, setEtag] = useState('')
  const [latest, setLatest] = useState<{ data: Dictionary; etag: string }>()
  const [invalid, setInvalid] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [filters, setFilters] = useState<DictionaryFilters>({})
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
  const preview = useDictionaryPreview(scope, code, mode === 'preview')
  const canDelete = access.can('read') && access.can('delete')
  const deletion = useDictionaryDeletion({
    scope,
    code,
    setCode,
    close: () => setMode(undefined),
    list,
    detail,
    canDelete,
  })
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
  function edit() {
    if (!detail.data) {
      return
    }
    setDraft(detail.data.data)
    setEtag(detail.data.etag)
    setMode('edit')
  }
  function save() {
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
          const result = await detail.refetch()
          setLatest(result.data)
          setConfirm(false)
        },
      },
    )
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
    preview,
    deletion,
    canDelete,
    close,
    edit,
    save,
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
        access.can('write') && (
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
        )
      }
    >
      {!mode && <BusinessWriteNotice writer={writer} />}
      {!mode && <BusinessWriteNotice writer={model.deletion.writer} />}
      <DictionaryListFilters
        filters={filters}
        onChange={(next) => {
          setFilters(next)
          list.setPage(1)
        }}
      />
      <BusinessTable
        list={list}
        columns={[
          { title: m.business_code(), render: (item) => item.code },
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
          <BusinessDetailButton
            onClick={() => {
              setCode(item.code)
              setMode('detail')
            }}
          />
        )}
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

function DictionaryDialog({
  model,
  scope,
  transfer,
}: {
  model: ReturnType<typeof useDictionariesPage>
  scope: BusinessScope
  transfer: (code: string, kind: 'import' | 'export') => void
}) {
  const transferAccess = useTransferAccess(scope)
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
    edit,
    save,
    access,
    deletion,
    canDelete,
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
      {mode === 'detail' && (
        <>
          {detail.isPending && <p role="status">{m.keylo_loading()}</p>}
          <ErrorNotice error={detail.error} />
          {detail.data && (
            <>
              <DictionaryContents value={deletion.confirmation?.data ?? detail.data.data} />
              {!deletion.confirmation && (
                <div className="flex flex-wrap gap-2">
                  {access.can('write') && <Button onClick={edit}>{m.business_edit()}</Button>}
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
              disabled={writer.feedback.busy || writer.blocked || Boolean(latest)}
              onClick={save}
            >
              {m.business_confirm()}
            </Button>
          ) : (
            <Button
              disabled={writer.feedback.busy || writer.blocked || Boolean(latest)}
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
