import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { m } from '@/paraglide/messages.js'
import { useState } from 'react'

import { dictionaryQuerySchema, type DictionaryQuery } from './business-contracts'
import { ListFilterBar, ListFilterSelect } from './list-panel'

export type DictionaryFilters = Pick<DictionaryQuery, 'q' | 'enabled' | 'is_public'>

export function DictionaryListFilters({
  filters,
  onChange,
}: {
  filters: DictionaryFilters
  onChange: (filters: DictionaryFilters) => void
}) {
  const [search, setSearch] = useState(filters.q ?? '')
  const [invalid, setInvalid] = useState(false)
  function submit() {
    const q = search.trim()
    if (q && !dictionaryQuerySchema.shape.q.safeParse(q).success) {
      setInvalid(true)
      return
    }
    setInvalid(false)
    onChange({ ...filters, q: q || undefined })
  }
  function clear() {
    setSearch('')
    setInvalid(false)
    onChange({})
  }
  return (
    <form
      aria-label={m.business_dictionary_search()}
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <ListFilterBar
        actions={
          <>
            <Button type="submit" className="h-9 pointer-coarse:h-11">
              {m.keylo_applications_query()}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="h-9 pointer-coarse:h-11"
              disabled={
                !search &&
                !invalid &&
                filters.q === undefined &&
                filters.enabled === undefined &&
                filters.is_public === undefined
              }
              onClick={clear}
            >
              {m.business_filter_reset()}
            </Button>
          </>
        }
      >
        <label htmlFor="dictionary-list-search" className="sr-only">
          {m.business_dictionary_search()}
        </label>
        <Input
          id="dictionary-list-search"
          type="search"
          placeholder={m.business_dictionary_search()}
          className="h-9 min-w-0 basis-full sm:flex-1 sm:basis-48 pointer-coarse:h-11"
          value={search}
          aria-invalid={invalid}
          aria-describedby={invalid ? 'dictionary-list-search-error' : undefined}
          onChange={(event) => {
            setSearch(event.target.value)
            setInvalid(false)
          }}
        />
        <div className="flex min-w-0 flex-1 gap-2">
          <label className="grid min-w-0 flex-1 gap-1 text-sm font-medium">
            {m.business_dictionary_enabled_filter()}
            <ListFilterSelect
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
            </ListFilterSelect>
          </label>
          <label className="grid min-w-0 flex-1 gap-1 text-sm font-medium">
            {m.business_dictionary_public_filter()}
            <ListFilterSelect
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
            </ListFilterSelect>
          </label>
        </div>
        {invalid && (
          <p
            id="dictionary-list-search-error"
            role="alert"
            className="text-destructive w-full text-sm"
          >
            {m.business_dictionary_search_hint()}
          </p>
        )}
      </ListFilterBar>
    </form>
  )
}
