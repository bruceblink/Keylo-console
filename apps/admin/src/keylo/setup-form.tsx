import { m } from '@/paraglide/messages.js'
import { useForm, useStore } from '@tanstack/react-form'
import { useState, type InputHTMLAttributes } from 'react'

import { type Bootstrap } from './contracts'
import { Field, useFieldFocus } from './feedback'
import { type SetupField, type SetupStep, type SetupValues } from './setup-contract'

export function fieldStep(name: SetupField): SetupStep {
  if (name === 'username' || name === 'password') {
    return 'administrator'
  }
  if (name === 'organization_name') {
    return 'organization'
  }
  if (name === 'code') {
    return 'mfa'
  }
  return 'site'
}

function issueField(path: string[]): SetupField | undefined {
  const name = path.at(-1)?.split('.').at(-1)
  if (
    name === 'code' ||
    name === 'username' ||
    name === 'password' ||
    name === 'installation_credential' ||
    name === 'organization_name' ||
    name === 'site_name' ||
    name === 'public_url'
  ) {
    return name
  }
}

export function useSetupForm(bootstrap: Bootstrap) {
  const focus = useFieldFocus()
  const form = useForm({
    defaultValues: {
      installation_credential: '',
      site_name: bootstrap.site_name,
      public_url: bootstrap.public_url ?? window.location.origin,
      organization_name: '',
      username: '',
      password: '',
      code: '',
    } satisfies SetupValues,
  })
  const values = useStore(form.store, (state) => state.values)
  const [errors, setErrors] = useState<Partial<Record<SetupField, string>>>({})

  function setIssue(name: SetupField, message?: string) {
    form.setFieldMeta(name, (meta) => ({
      ...meta,
      errorMap: { ...meta.errorMap, onMount: message },
    }))
  }
  function markInvalid(fields: SetupField[]) {
    setErrors(Object.fromEntries(fields.map((name) => [name, m.keylo_invalid_input()])))
    for (const name of fields) {
      setIssue(name, m.keylo_invalid_input())
    }
  }
  function applyIssues(paths: string[][]): SetupField | undefined {
    const fields = paths.map(issueField).filter((name): name is SetupField => Boolean(name))
    markInvalid(fields)
    return fields[0]
  }
  function clearSecrets() {
    form.setFieldValue('installation_credential', '')
    form.setFieldValue('password', '')
    form.setFieldValue('code', '')
  }
  function clearCode() {
    form.setFieldValue('code', '')
    setIssue('code')
    setErrors({})
  }
  function field(name: SetupField, label: string, props: InputHTMLAttributes<HTMLInputElement>) {
    return (
      <form.Field name={name}>
        {(control) => {
          const issue = control.state.meta.errors[0]
          return (
            <Field
              {...props}
              name={name}
              label={label}
              value={control.state.value}
              error={typeof issue === 'string' ? issue : errors[name]}
              onChange={(event) => {
                control.handleChange(event.target.value)
                setIssue(name)
                setErrors((old) => ({ ...old, [name]: undefined }))
              }}
              onBlur={control.handleBlur}
            />
          )
        }}
      </form.Field>
    )
  }
  return { values, field, focus, markInvalid, applyIssues, clearSecrets, clearCode }
}
