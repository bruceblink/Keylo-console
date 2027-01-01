import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { m } from '@/paraglide/messages.js'
import { useState } from 'react'

import { BusinessWriteNotice, type useBusinessWrite } from './business-write'
import { keyloClient } from './client'
import { Field, useFieldFocus } from './feedback'
import {
  createPlatformIdentitySourceSchema,
  platformIdentitySourceCallback,
  updatePlatformIdentitySourceSchema,
  type PlatformIdentitySourceDetail,
} from './platform-identity-source-contracts'
import { useKeylo } from './store'

type Writer = ReturnType<typeof useBusinessWrite>
type Fields = {
  name: string
  display_name: string
  issuer: string
  client_id: string
  client_secret: string
  redirect_uri: string
}

const emptyFields: Fields = {
  name: '',
  display_name: '',
  issuer: '',
  client_id: '',
  client_secret: '',
  redirect_uri: '',
}

const labels: Record<keyof Fields, () => string> = {
  name: m.keylo_identity_sources_name,
  display_name: m.keylo_profile_display_name,
  issuer: m.keylo_identity_sources_issuer,
  client_id: m.keylo_oidc_client_id,
  client_secret: m.keylo_identity_sources_secret,
  redirect_uri: m.keylo_identity_sources_redirect,
}

/** 密钥只留在当前表单。核对页面不读取或显示密钥。 */
function SourceField({
  field,
  value,
  invalid,
  onChange,
  readOnly = false,
}: {
  field: keyof Fields
  value: string
  invalid: boolean
  onChange: (value: string) => void
  readOnly?: boolean
}) {
  const hint =
    field === 'redirect_uri'
      ? m.keylo_identity_sources_redirect_hint()
      : field === 'client_secret'
        ? m.keylo_identity_sources_secret_hint()
        : undefined
  const name = `identity_source_${field}`
  return (
    <div className="grid min-w-0 gap-1.5">
      <Field
        name={name}
        label={labels[field]()}
        type={field === 'client_secret' ? 'password' : 'text'}
        value={value}
        required
        readOnly={readOnly}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        aria-describedby={hint ? `keylo-${name}-hint` : undefined}
        error={invalid ? m.keylo_identity_sources_invalid() : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {hint && (
        <p id={`keylo-${name}-hint`} className="text-muted-foreground text-sm">
          {hint}
        </p>
      )}
    </div>
  )
}

function Review({
  fields,
  keys,
  secret,
}: {
  fields: Fields
  keys: (keyof Fields)[]
  secret: boolean
}) {
  return (
    <dl className="border-border grid min-w-0 gap-3 rounded-lg border p-3 text-sm wrap-anywhere">
      {keys
        .filter((key) => key !== 'client_secret')
        .map((key) => (
          <div key={key}>
            <dt className="text-muted-foreground">{labels[key]()}</dt>
            <dd className="font-medium">
              {key === 'name' ? fields[key].trim().toLowerCase() : fields[key].trim()}
            </dd>
          </div>
        ))}
      {secret && <p>{m.keylo_identity_sources_review_secret()}</p>}
    </dl>
  )
}

function SourceFormFields({
  fields,
  keys,
  invalid,
  oidc,
  rotate,
  onRotate,
  onChange,
  callbackKnown,
}: {
  fields: Fields
  keys: (keyof Fields)[]
  invalid: (keyof Fields)[]
  oidc: boolean
  rotate: boolean
  onRotate: (value: boolean) => void
  onChange: (key: keyof Fields, value: string) => void
  callbackKnown: boolean
}) {
  return (
    <>
      {keys
        .filter((key) => key !== 'client_secret')
        .map((key) => (
          <SourceField
            key={key}
            field={key}
            value={fields[key]}
            invalid={invalid.includes(key)}
            readOnly={key === 'redirect_uri' && callbackKnown}
            onChange={(value) => onChange(key, value)}
          />
        ))}
      {oidc && (
        <div className="grid gap-2">
          <label className="flex min-h-9 items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={rotate}
              onChange={(event) => onRotate(event.target.checked)}
            />
            {m.keylo_identity_sources_rotate()}
          </label>
          {rotate && (
            <p className="text-warning text-sm">{m.keylo_identity_sources_rotate_hint()}</p>
          )}
        </div>
      )}
      {keys.includes('client_secret') && (
        <SourceField
          field="client_secret"
          value={fields.client_secret}
          invalid={invalid.includes('client_secret')}
          onChange={(value) => onChange('client_secret', value)}
        />
      )}
    </>
  )
}

type FormProps = {
  writer: Writer
  source?: PlatformIdentitySourceDetail
  etag?: string
  onClose: () => void
  onSaved: (id: string) => void
  onConflict: () => Promise<unknown>
}

function useIdentitySourceForm({ writer, source, etag, onSaved, onConflict }: FormProps) {
  const publicUrl = useKeylo((state) => state.bootstrap?.public_url)
  const callback = platformIdentitySourceCallback(publicUrl)
  const [fields, setFields] = useState<Fields>({
    ...emptyFields,
    display_name: source?.display_name ?? '',
    redirect_uri: source ? '' : (callback ?? ''),
  })
  const [rotate, setRotate] = useState(false)
  const [invalid, setInvalid] = useState<(keyof Fields)[]>([])
  const [review, setReview] = useState(false)
  const focus = useFieldFocus()
  const keys: (keyof Fields)[] = source
    ? ['display_name', ...(rotate ? ['client_secret' as const] : [])]
    : ['name', 'display_name', 'issuer', 'client_id', 'redirect_uri', 'client_secret']
  const input = source
    ? {
        display_name: fields.display_name,
        ...(rotate ? { client_secret: fields.client_secret } : {}),
      }
    : fields
  const schema = source ? updatePlatformIdentitySourceSchema : createPlatformIdentitySourceSchema

  function validate() {
    const parsed = schema.safeParse(input)
    if (parsed.success) {
      setInvalid([])
      return true
    }
    const bad = keys.filter((key) => parsed.error.issues.some((issue) => issue.path[0] === key))
    setInvalid(bad)
    if (bad[0]) {
      focus(`identity_source_${bad[0]}`)
    }
    return false
  }

  function submit() {
    if (writer.blocked || (source && !etag) || !validate()) {
      return
    }
    let savedId: string | undefined
    writer.submit(
      async (operation, proof) => {
        const result =
          source && etag
            ? await keyloClient.replacePlatformIdentitySource(
                source.id,
                input,
                etag,
                operation,
                proof,
              )
            : await keyloClient.createPlatformIdentitySource(fields, operation, proof)
        savedId = result.data.id
        return result
      },
      {
        onSuccess: (id) => {
          const target = id ?? savedId
          if (target) {
            onSaved(target)
          }
        },
        onConflict,
        onVerification: () => {},
      },
    )
  }

  function change(key: keyof Fields, value: string) {
    setFields((current) => ({ ...current, [key]: value }))
    setInvalid((current) => current.filter((item) => item !== key))
    if (!writer.blocked) {
      writer.clear()
    }
  }

  return {
    fields,
    rotate,
    setRotate,
    invalid,
    review,
    setReview,
    keys,
    callback,
    validate,
    submit,
    change,
  }
}

export function IdentitySourceForm(props: FormProps) {
  const { writer, source, onClose } = props
  const {
    fields,
    rotate,
    setRotate,
    invalid,
    review,
    setReview,
    keys,
    callback,
    validate,
    submit,
    change,
  } = useIdentitySourceForm(props)

  return (
    <Dialog
      open={!writer.verifying}
      onOpenChange={(open) => {
        if (!open && !writer.verifying && !writer.feedback.busy) {
          onClose()
        }
      }}
    >
      <DialogContent className="max-h-[calc(100dvh-2rem)] min-w-0 overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {source ? m.keylo_identity_sources_edit() : m.keylo_identity_sources_create()}
          </DialogTitle>
          <DialogDescription>
            {source ? m.keylo_identity_sources_edit_hint() : m.keylo_identity_sources_create_hint()}
          </DialogDescription>
        </DialogHeader>
        <form
          noValidate
          autoComplete="off"
          className="content-indent grid min-w-0 gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            if (writer.blocked || writer.feedback.busy || writer.feedback.seconds) {
              return
            }
            if (review) {
              submit()
            } else if (validate()) {
              setReview(true)
            }
          }}
        >
          {review ? (
            <Review fields={fields} keys={keys} secret={!source || rotate} />
          ) : (
            <SourceFormFields
              fields={fields}
              keys={keys}
              invalid={invalid}
              oidc={source?.source_type === 'oidc_upstream'}
              callbackKnown={Boolean(callback)}
              rotate={rotate}
              onChange={change}
              onRotate={(value) => {
                setRotate(value)
                change('client_secret', '')
              }}
            />
          )}
          <BusinessWriteNotice writer={writer} />
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={writer.feedback.busy || writer.blocked}
              onClick={() => (review ? setReview(false) : onClose())}
            >
              {review ? m.keylo_back() : m.keylo_cancel()}
            </Button>
            <Button
              type="submit"
              disabled={writer.blocked || writer.feedback.busy || Boolean(writer.feedback.seconds)}
            >
              {review
                ? m.common_confirm()
                : source
                  ? m.keylo_identity_sources_edit()
                  : m.keylo_identity_sources_create()}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
