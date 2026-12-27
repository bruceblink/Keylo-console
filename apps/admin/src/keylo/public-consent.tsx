import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'

/** 用户明确选择后，浏览器原生提交授权字段并跟随 Keylo 的回调。 */
export function PublicConsent({ fields }: { fields: [string, string][] }) {
  return (
    <form className="grid gap-3" method="post" action="/v1/oidc/consent">
      {fields.map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <p>{m.keylo_public_consent()}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="decision" value="approve">
          {m.keylo_public_approve()}
        </Button>
        <Button type="submit" name="decision" value="deny" variant="outline">
          {m.keylo_public_deny()}
        </Button>
      </div>
    </form>
  )
}
