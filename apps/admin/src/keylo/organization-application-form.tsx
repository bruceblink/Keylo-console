import { Button } from '@/components/ui/button'
import { DialogFooter } from '@/components/ui/dialog'
import { m } from '@/paraglide/messages.js'
import { useForm } from '@tanstack/react-form'
import { useState, type ReactNode } from 'react'

import { KeyloError } from './client'
import { Field, useFieldFocus } from './feedback'
import {
  applicationCreateSchema,
  applicationKindSchema,
  applicationUpdateSchema,
  type ApplicationCreate,
  type ApplicationDetail,
  type ApplicationKind,
  type ApplicationUpdate,
} from './organization-application-contracts'
import { applicationKindLabels } from './organization-application-labels'

type TextField = 'slug' | 'name' | 'description' | 'contact_email' | 'api_base_url'
type FieldName = TextField | 'kind'
const labels: Record<FieldName, () => string> = {
  slug: m.keylo_applications_slug,
  name: m.keylo_applications_name,
  kind: m.keylo_applications_kind,
  description: m.keylo_applications_description_field,
  contact_email: m.keylo_applications_email,
  api_base_url: m.keylo_applications_url,
}

function isField(value: PropertyKey | undefined): value is FieldName {
  return typeof value === 'string' && Object.hasOwn(labels, value)
}

function applicationInput(value: Record<FieldName, string>) {
  return {
    name: value.name,
    kind: value.kind as ApplicationKind,
    description: value.description === '' ? null : value.description,
    contact_email: value.contact_email === '' ? null : value.contact_email,
    api_base_url: value.api_base_url === '' ? null : value.api_base_url,
  }
}

type ApplicationFormProps = {
  initial?: ApplicationDetail
  disabled: boolean
  error: unknown
  slugConflict: boolean
  onSave: (input: ApplicationCreate | ApplicationUpdate) => void
  onClose: () => void
  notice: ReactNode
}

/** 表单保留用户输入。提交时按接口规则检查并规范化可空字段。 */
function useApplicationForm({ initial, error, slugConflict, onSave }: ApplicationFormProps) {
  const focus = useFieldFocus()
  const [changed, setChanged] = useState<FieldName[]>([])
  const form = useForm({
    defaultValues: {
      slug: initial?.slug ?? '',
      name: initial?.name ?? '',
      kind: initial?.kind ?? ('web' as ApplicationKind),
      description: initial?.description ?? '',
      contact_email: initial?.contact_email ?? '',
      api_base_url: initial?.api_base_url ?? '',
    },
    onSubmit: ({ value }) => {
      const input = applicationInput(value)
      const parsed = initial
        ? applicationUpdateSchema.safeParse(input)
        : applicationCreateSchema.safeParse({ ...input, slug: value.slug })
      if (parsed.success) {
        onSave(parsed.data)
        return
      }
      const fields = [...new Set(parsed.error.issues.map((issue) => issue.path[0]).filter(isField))]
      for (const name of fields) {
        form.setFieldMeta(name, (meta) => ({
          ...meta,
          errorMap: { ...meta.errorMap, onMount: m.keylo_applications_invalid() },
        }))
      }
      if (fields[0]) {
        focus(`application_${fields[0]}`)
      }
    },
  })
  function change(name: FieldName) {
    setChanged((current) => [...current, name])
    form.setFieldMeta(name, (meta) => ({
      ...meta,
      errorMap: { ...meta.errorMap, onMount: undefined },
    }))
  }
  function fieldError(name: FieldName, local: unknown) {
    if (typeof local === 'string') {
      return local
    }
    if (changed.includes(name)) {
      return undefined
    }
    if (name === 'slug' && slugConflict) {
      return m.keylo_applications_slug_conflict()
    }
    if (error instanceof KeyloError && error.issues?.some((issue) => issue.path.at(-1) === name)) {
      return m.keylo_applications_invalid()
    }
  }
  function textField(name: TextField) {
    return (
      <form.Field name={name}>
        {(control) => (
          <Field
            name={`application_${name}`}
            label={labels[name]()}
            required={name === 'slug' || name === 'name'}
            value={control.state.value}
            error={fieldError(name, control.state.meta.errors[0])}
            onBlur={control.handleBlur}
            onChange={(event) => {
              control.handleChange(event.target.value)
              change(name)
            }}
          />
        )}
      </form.Field>
    )
  }
  return { form, change, textField, setChanged }
}

export function ApplicationForm(props: ApplicationFormProps) {
  const { initial, disabled, onClose, notice } = props
  const { form, change, textField, setChanged } = useApplicationForm(props)
  return (
    <form
      noValidate
      className="content-indent grid min-w-0 gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        setChanged([])
        void form.handleSubmit()
      }}
    >
      <fieldset disabled={disabled} className="grid min-w-0 gap-3">
        {!initial && textField('slug')}
        {textField('name')}
        <form.Field name="kind">
          {(control) => (
            <div className="grid gap-1.5">
              <label htmlFor="keylo-application_kind" className="text-sm font-medium">
                {labels.kind()}
              </label>
              <select
                id="keylo-application_kind"
                className="border-input bg-background h-11 rounded-md border px-3"
                value={control.state.value}
                onBlur={control.handleBlur}
                onChange={(event) => {
                  control.handleChange(applicationKindSchema.parse(event.target.value))
                  change('kind')
                }}
              >
                {applicationKindSchema.options.map((kind) => (
                  <option key={kind} value={kind}>
                    {applicationKindLabels[kind]()}
                  </option>
                ))}
              </select>
            </div>
          )}
        </form.Field>
        {textField('description')}
        {textField('contact_email')}
        {textField('api_base_url')}
      </fieldset>
      {notice}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {m.keylo_cancel()}
        </Button>
        <Button type="submit" disabled={disabled}>
          {initial ? m.keylo_applications_save() : m.keylo_applications_create()}
        </Button>
      </DialogFooter>
    </form>
  )
}
