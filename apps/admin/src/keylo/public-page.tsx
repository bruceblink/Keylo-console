import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { useEffect, useState } from 'react'

import { KeyloAuthFrame } from './auth-frame'
import { PublicAccount } from './public-account'
import { consumePublicEntry, type PublicEntry } from './public-entry'
import { PublicOidc } from './public-oidc'
import { usePageTitle } from './title'

/** 公共交接不初始化管理台会话。只允许顶层浏览器访问。 */
function PublicPage({
  entry,
  locale,
  onLocaleChange,
}: {
  entry: PublicEntry
  locale: string
  onLocaleChange: () => void
}) {
  const blocked = typeof window !== 'undefined' && window.top !== window.self
  const title =
    entry.kind === 'oidc' || window.location.pathname === '/oidc/authorize'
      ? m.keylo_public_authorize()
      : entry.kind === 'verify' || window.location.pathname === '/account/email-verification'
        ? m.keylo_public_verify()
        : m.keylo_public_reset()
  usePageTitle(title)
  return (
    <KeyloAuthFrame siteName="Keylo Console" onLocaleChange={onLocaleChange} localeKey={locale}>
      {blocked || entry.kind === 'invalid' ? (
        <div className="grid gap-4">
          <h1>{title}</h1>
          <div className="content-indent grid gap-4">
            <p role="alert" className="auth-message">
              {window.location.pathname === '/oidc/authorize'
                ? m.keylo_public_oidc_invalid()
                : m.keylo_public_invalid()}
            </p>
            <a
              className="text-muted-foreground hover:text-foreground w-fit text-sm underline underline-offset-4"
              href="/sign-in"
            >
              {m.keylo_return_login()}
            </a>
          </div>
        </div>
      ) : entry.kind === 'oidc' ? (
        <PublicOidc fields={entry.fields} locale={locale} />
      ) : (
        <PublicAccount kind={entry.kind} initialToken={entry.token} locale={locale} />
      )}
    </KeyloAuthFrame>
  )
}

/** 同一路径再次收到邮件片段时，清除旧表单状态并读取新链接。 */
export function PublicRoot({ initial }: { initial: PublicEntry }) {
  const [current, setCurrent] = useState({ entry: initial, version: 0 })
  const [locale, setLocale] = useState(getLocale)
  useEffect(() => {
    const changed = () => {
      const entry = consumePublicEntry(window.location, window.history)
      if (entry) {
        setCurrent((previous) => ({ entry, version: previous.version + 1 }))
      }
    }
    window.addEventListener('hashchange', changed)
    return () => window.removeEventListener('hashchange', changed)
  }, [])
  return (
    <PublicPage
      key={current.version}
      entry={current.entry}
      locale={locale}
      onLocaleChange={() => setLocale(getLocale())}
    />
  )
}
