import { Input } from '@/components/ui/input'
import { m } from '@/paraglide/messages.js'
import { useId, useState } from 'react'

import { directoryTextSchema } from './directory-query'
import { ListFilterBar, ListFilterSearch, ListFilterSelect } from './list-panel'

type Filters<S extends string> = { q?: string; status?: S }
type StatusOption<S extends string> = { value: S; label: string }

export function memberStatusOptions() {
  return [
    { value: 'active', label: m.keylo_role_status_active() },
    { value: 'disabled', label: m.keylo_role_status_disabled() },
  ] as const
}

export function announcementStatusOptions() {
  return [
    { value: 'draft', label: m.business_draft() },
    { value: 'published', label: m.business_published() },
    { value: 'withdrawn', label: m.business_withdrawn() },
    { value: 'archived', label: m.business_archived() },
  ] as const
}

/** 输入只在提交时生效，避免每次键入都请求服务。 */
export function DirectoryListFilter<S extends string>({
  label,
  value,
  options,
  onApply,
}: {
  label: string
  value: Filters<S>
  options?: readonly StatusOption<S>[]
  onApply: (value: Filters<S>) => void
}) {
  const id = useId()
  const [text, setText] = useState(value.q ?? '')
  const [status, setStatus] = useState<S | ''>(value.status ?? '')
  const [invalid, setInvalid] = useState(false)

  function submit() {
    const parsed = directoryTextSchema.safeParse(text)
    if (!parsed.success && text !== '' && !(/^\s*$/u.test(text) && !/[\p{Cc}]/u.test(text))) {
      setInvalid(true)
      return
    }
    setInvalid(false)
    const q = parsed.success ? parsed.data : undefined
    setText(q ?? '')
    onApply({ ...(q ? { q } : {}), ...(status ? { status } : {}) })
  }

  function clear() {
    setText('')
    setStatus('')
    setInvalid(false)
    onApply({})
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <ListFilterBar
        search={
          <ListFilterSearch
            empty={!text}
            onClear={clear}
            clearLabel={m.keylo_applications_clear()}
            clearDisabled={!text && !status && !value.q && !value.status}
          >
            <label htmlFor={`${id}-search`} className="sr-only">
              {label}
            </label>
            <Input
              id={`${id}-search`}
              type="search"
              placeholder={label}
              value={text}
              aria-invalid={invalid}
              aria-describedby={invalid ? `${id}-error` : undefined}
              onChange={(event) => {
                setText(event.target.value)
                setInvalid(false)
              }}
            />
          </ListFilterSearch>
        }
      >
        {options && (
          <>
            <label htmlFor={`${id}-status`} className="sr-only">
              {m.business_status()}
            </label>
            <ListFilterSelect
              id={`${id}-status`}
              value={status}
              onChange={(event) =>
                setStatus(
                  options.find((option) => option.value === event.target.value)?.value ?? '',
                )
              }
            >
              <option value="">{m.keylo_department_filter_all()}</option>
              {options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </ListFilterSelect>
          </>
        )}
        {invalid && (
          <p id={`${id}-error`} role="alert" className="text-destructive w-full text-sm">
            {m.keylo_applications_search_invalid()}
          </p>
        )}
      </ListFilterBar>
    </form>
  )
}
