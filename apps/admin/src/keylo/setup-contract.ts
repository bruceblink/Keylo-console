import { hasControl, validPassword, validUsername } from './account-validation'
import { type Bootstrap, type InstallationRequest } from './contracts'

export type SetupValues = {
  installation_credential: string
  site_name: string
  public_url: string
  organization_name: string
  username: string
  password: string
  code: string
}
export type SetupField = keyof SetupValues
export type SetupStep = 'site' | 'administrator' | 'organization' | 'mfa'

function validName(value: string) {
  return Boolean(value.trim()) && Array.from(value).length <= 200 && !hasControl(value)
}

export function validPublicUrl(value: string) {
  try {
    const url = new URL(value)
    return (
      ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      url.pathname === '/' &&
      !url.search &&
      !url.hash
    )
  } catch {
    return false
  }
}

// 返回需要修正的字段，由页面提供当前语言的提示。
export function invalidSetupFields(step: SetupStep, value: SetupValues, withMfa: boolean) {
  const invalid: SetupField[] = []
  if (step === 'site') {
    if (!value.installation_credential) {
      invalid.push('installation_credential')
    }
    if (!validName(value.site_name)) {
      invalid.push('site_name')
    }
    if (!validPublicUrl(value.public_url)) {
      invalid.push('public_url')
    }
  }
  if (step === 'administrator') {
    if (!validUsername(value.username)) {
      invalid.push('username')
    }
    if (!validPassword(value.password)) {
      invalid.push('password')
    }
  }
  if (step === 'organization' && !validName(value.organization_name)) {
    invalid.push('organization_name')
  }
  if (step === 'mfa' && withMfa && !/^\d{6}$/.test(value.code)) {
    invalid.push('code')
  }
  return invalid
}

// 20 个随机字节编码为无填充的 RFC 4648 Base32。密钥仅保留在当前页面内存中。
export function createTotpSecret() {
  const bytes = crypto.getRandomValues(new Uint8Array(20))
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = 0
  let buffer = 0
  let result = ''
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte
    bits += 8
    while (bits >= 5) {
      bits -= 5
      result += alphabet[(buffer >>> bits) & 31]
    }
  }
  return result
}

export function totpSetupUri(secret: string, site: string, username: string) {
  // 限制验证器标签长度，避免长站点名或用户名超出二维码容量。
  const issuer = Array.from(site).slice(0, 32).join('')
  const account = Array.from(username).slice(0, 32).join('')
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`
  const params = new URLSearchParams({ secret, issuer })
  return `otpauth://totp/${label}?${params}`
}

export function setupRequest(
  mode: Bootstrap['mode'],
  value: SetupValues,
  secret?: string,
): InstallationRequest {
  return {
    mode: 'platform',
    deployment_mode: mode,
    installation_credential: value.installation_credential,
    site_name: value.site_name.trim(),
    public_url: value.public_url,
    administrator: { username: value.username, password: value.password },
    ...(mode === 'saas-platform' ? { organization_name: value.organization_name.trim() } : {}),
    ...(secret ? { totp: { secret, code: value.code }, recovery_codes: true as const } : {}),
  }
}
