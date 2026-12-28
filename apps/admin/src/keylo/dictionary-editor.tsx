import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { m } from '@/paraglide/messages.js'

import { type Dictionary, type PublishedDictionary } from './business-contracts'
import { BusinessField } from './business-ui'

function moveItem(items: Dictionary['items'], from: number, to: number) {
  const next = [...items]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

export function DictionaryEditor({
  value,
  change,
  creating,
}: {
  value: Dictionary
  change: (value: Dictionary) => void
  creating: boolean
}) {
  return (
    <div className="grid gap-4">
      <BusinessField id="dictionary-code" label={m.business_code()}>
        <Input
          id="dictionary-code"
          value={value.code}
          disabled={!creating}
          onChange={(event) => change({ ...value, code: event.target.value })}
        />
      </BusinessField>
      <BusinessField id="dictionary-name" label={m.business_name()}>
        <Input
          id="dictionary-name"
          value={value.name}
          onChange={(event) => change({ ...value, name: event.target.value })}
        />
      </BusinessField>
      <div className="flex flex-wrap gap-4">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={value.enabled}
            onChange={(event) => change({ ...value, enabled: event.target.checked })}
          />
          {m.business_enabled()}
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={value.is_public}
            onChange={(event) => change({ ...value, is_public: event.target.checked })}
          />
          {m.business_public()}
        </label>
      </div>
      <DictionaryItems value={value} change={change} />
    </div>
  )
}

function DictionaryItems({
  value,
  change,
}: {
  value: Dictionary
  change: (value: Dictionary) => void
}) {
  function updateItem(index: number, patch: Partial<Dictionary['items'][number]>) {
    change({
      ...value,
      items: value.items.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    })
  }
  return (
    <fieldset className="grid min-w-0 gap-3">
      <legend className="font-medium">{m.business_items()}</legend>
      {value.items.map((item, index) => (
        <div key={index} className="grid min-w-0 gap-2 rounded-lg border p-3">
          <BusinessField id={`item-value-${index}`} label={m.business_value()}>
            <Input
              id={`item-value-${index}`}
              value={item.value}
              onChange={(event) => updateItem(index, { value: event.target.value })}
            />
          </BusinessField>
          <BusinessField id={`item-label-${index}`} label={m.business_label()}>
            <Input
              id={`item-label-${index}`}
              value={item.label}
              onChange={(event) => updateItem(index, { label: event.target.value })}
            />
          </BusinessField>
          <div className="flex flex-wrap gap-3">
            <label>
              <input
                type="checkbox"
                checked={item.enabled}
                onChange={(e) => updateItem(index, { enabled: e.target.checked })}
              />{' '}
              {m.business_enabled()}
            </label>
            <label>
              <input
                type="checkbox"
                checked={item.is_public}
                onChange={(e) => updateItem(index, { is_public: e.target.checked })}
              />{' '}
              {m.business_public()}
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={index === 0}
              onClick={() => change({ ...value, items: moveItem(value.items, index, index - 1) })}
            >
              {m.business_up()}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={index === value.items.length - 1}
              onClick={() => change({ ...value, items: moveItem(value.items, index, index + 1) })}
            >
              {m.business_down()}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => change({ ...value, items: value.items.filter((_, i) => i !== index) })}
            >
              {m.business_remove()}
            </Button>
          </div>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        disabled={value.items.length >= 100}
        onClick={() =>
          change({
            ...value,
            items: [...value.items, { value: '', label: '', enabled: true, is_public: true }],
          })
        }
      >
        {m.business_add()}
      </Button>
    </fieldset>
  )
}

export function DictionaryContents({ value }: { value: Dictionary | PublishedDictionary }) {
  return (
    <div className="grid min-w-0 gap-2 wrap-anywhere">
      <p>
        {value.code} · {value.name}
      </p>
      <ol className="grid gap-1 ps-5">
        {value.items.map((item) => (
          <li key={item.value}>
            {item.value} · {item.label}
            {'enabled' in item &&
              ` · ${m.business_enabled()}: ${item.enabled ? '✓' : '–'} · ${m.business_public()}: ${item.is_public ? '✓' : '–'}`}
          </li>
        ))}
      </ol>
    </div>
  )
}
