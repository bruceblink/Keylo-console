import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'

function prepareConsentSubmission() {
  // 原生同源表单需要真实 Origin，跨源回调仍不发送 Referer。
  const policy = document.querySelector<HTMLMetaElement>('meta[name="referrer"]')
  if (policy) {
    policy.content = 'same-origin'
  }
}

/** 用户明确选择后，浏览器原生提交授权字段并跟随 Keylo 的回调。 */
export function PublicConsent({ fields, csrf }: { fields: [string, string][]; csrf: string }) {
  return (
    <form
      className="grid gap-3"
      method="post"
      action="/v1/oidc/consent"
      onSubmit={prepareConsentSubmission}
    >
      {fields.map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <input type="hidden" name="console_csrf_token" value={csrf} />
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
