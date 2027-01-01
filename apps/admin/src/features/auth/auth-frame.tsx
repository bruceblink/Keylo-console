import './auth-layout.css'

import { Logo } from '@/assets/logo'
import { LocaleSwitch } from '@/components/locale-switch'
import { ThemeSwitch } from '@/components/theme-switch'
import { GlareHover } from '@/components/ui/glare-hover'
import { m } from '@/paraglide/messages.js'

export function AuthFrame({
  siteName,
  children,
  onLocaleChange,
  localeKey,
  footer,
}: {
  siteName: string
  children: React.ReactNode
  onLocaleChange?: () => void
  localeKey?: string
  footer?: React.ReactNode
}) {
  const card = (
    <div className="bg-card text-card-foreground shadow-foreground/5 grid w-full max-w-5xl overflow-hidden rounded-2xl border shadow-sm md:grid-cols-[0.9fr_1.1fr]">
      <GlareHover className="auth-brand isolate flex min-h-28 px-6 py-5 sm:px-8 md:min-h-[38rem] md:p-8 max-md:[&>[data-slot=glare]]:hidden">
        <div className="relative z-10 flex max-w-[72%] min-w-0 items-center gap-2.5 self-center md:max-w-full md:gap-3 md:self-start">
          <Logo className="size-9 md:size-10" />
          <div className="grid min-w-0 gap-0.5">
            <span className="text-lg font-semibold tracking-tight wrap-anywhere md:text-xl">
              {siteName}
            </span>
            <span className="auth-brand-tagline text-xs leading-snug md:text-sm">
              {m.app_tagline()}
            </span>
          </div>
        </div>
      </GlareHover>
      <div className="auth-form-panel relative flex min-w-0 items-center justify-center px-5 py-[4.25rem] sm:px-10 md:px-12">
        <div key={localeKey} className="absolute end-3 top-3 flex gap-1 md:end-4 md:top-4">
          <ThemeSwitch />
          <LocaleSwitch onChange={onLocaleChange} />
        </div>
        <div className="auth-content w-full max-w-sm">{children}</div>
      </div>
    </div>
  )
  if (footer) {
    return (
      <div className="bg-muted/35 flex min-h-dvh flex-col">
        <main className="flex flex-1 items-center justify-center px-4 py-6 sm:p-8">{card}</main>
        {footer}
      </div>
    )
  }
  return (
    <main className="bg-muted/35 flex min-h-svh items-center justify-center px-4 py-6 sm:p-8">
      {card}
    </main>
  )
}
