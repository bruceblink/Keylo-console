import '@/styles/index.css'

import { m } from '@/paraglide/messages.js'
import { getLocale, setLocale } from '@/paraglide/runtime.js'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page } from 'vitest/browser'

import { AccountTotpRebind } from './account-totp-rebind'
import { keyloClient } from './client'
import { LocalizedRecoveryCodes } from './recovery-codes-confirmation'

for (const locale of ['zh-CN', 'en'] as const) {
  for (const dark of [false, true]) {
    test(`320px ${locale} ${dark ? '暗色' : '亮色'}恢复码布局与清除`, async () => {
      const previousLocale = getLocale()
      const rootElement = document.documentElement
      const previousDark = rootElement.classList.contains('dark')
      await setLocale(locale, { reload: false })
      rootElement.classList.toggle('dark', dark)
      const host = document.createElement('div')
      host.className = 'bg-background text-foreground'
      host.style.width = '320px'
      host.style.padding = '8px'
      document.body.append(host)
      const root = createRoot(host)
      const codes = Array.from(
        { length: 10 },
        (_, index) => `${index.toString(16).padStart(8, '0')}-00000000-00000000-00000000`,
      )
      root.render(
        <LocalizedRecoveryCodes
          codes={codes}
          onConfirm={() => root.render(null)}
          onDiscard={() => root.render(null)}
        />,
      )
      onTestFinished(async () => {
        root.unmount()
        host.remove()
        rootElement.classList.toggle('dark', previousDark)
        await setLocale(previousLocale, { reload: false })
      })
      await expect.poll(() => Boolean(host.querySelector('ol li'))).toBe(true)
      const title = host.querySelector('h2')!
      const instruction = host.querySelector('p')!
      const list = host.querySelector('ol')!
      expect(instruction.getBoundingClientRect().left).toBeGreaterThan(
        title.getBoundingClientRect().left,
      )
      expect(list.getBoundingClientRect().left).toBe(instruction.getBoundingClientRect().left)
      expect(host.scrollWidth <= host.clientWidth).toBe(true)
      expect(list.scrollWidth <= list.clientWidth).toBe(true)
      expect(
        [...list.querySelectorAll('li')].every((item, index) => item.textContent === codes[index]),
      ).toBe(true)
      await page.getByRole('checkbox').click()
      await page
        .getByRole('button', { name: locale === 'en' ? 'Confirm and continue' : '确认保存并继续' })
        .click()
      await expect.poll(() => Boolean(host.querySelector('ol'))).toBe(false)
      expect(host.textContent.includes(codes[0]!)).toBe(false)
    })

    test(`320px ${locale} ${dark ? '暗色' : '亮色'}换绑表单与取消`, async () => {
      const previousLocale = getLocale()
      const rootElement = document.documentElement
      const previousDark = rootElement.classList.contains('dark')
      await setLocale(locale, { reload: false })
      rootElement.classList.toggle('dark', dark)
      const host = document.createElement('div')
      host.className = 'bg-background text-foreground'
      host.style.width = '320px'
      host.style.padding = '8px'
      document.body.append(host)
      const root = createRoot(host)
      const enrollment = {
        enrollment_id: 'a'.repeat(43),
        secret: 'JBSWY3DPEHPK3PXP',
        provisioning_uri: 'otpauth://totp/Keylo:test?secret=JBSWY3DPEHPK3PXP',
        expires_at: new Date(Date.now() + 300_000).toISOString(),
      }
      vi.spyOn(keyloClient, 'startAccountTotpRebind').mockResolvedValue(enrollment)
      root.render(<AccountTotpRebind onCancel={() => root.render(null)} onComplete={() => {}} />)
      onTestFinished(async () => {
        root.unmount()
        host.remove()
        vi.restoreAllMocks()
        rootElement.classList.toggle('dark', previousDark)
        await setLocale(previousLocale, { reload: false })
      })
      await page.getByLabelText(m.keylo_username()).fill('test-user')
      await page.getByLabelText(m.keylo_totp_password()).fill('test-password')
      await page
        .getByLabelText(m.keylo_totp_recovery_code())
        .fill('00000000-00000000-00000000-00000000')
      await page.getByRole('button', { name: m.keylo_totp_rebind_start() }).click()
      await expect.poll(() => Boolean(host.querySelector('svg[role="img"]'))).toBe(true)
      const form = host.querySelector('form')!
      const title = form.querySelector('h2')!
      const content = form.querySelector('.content-indent')!
      expect(content.firstElementChild!.getBoundingClientRect().left).toBeGreaterThan(
        title.getBoundingClientRect().left,
      )
      expect(host.scrollWidth <= host.clientWidth).toBe(true)
      expect(form.scrollWidth <= form.clientWidth).toBe(true)
      await page.getByRole('button', { name: m.keylo_cancel() }).click()
      await expect.poll(() => Boolean(host.querySelector('form'))).toBe(false)
      expect(host.textContent.includes(enrollment.secret)).toBe(false)
    })
  }
}
