import { describe, expect, it } from 'vitest'

import {
  createTotpSecret,
  invalidSetupFields,
  setupRequest,
  totpSetupUri,
  validPublicUrl,
  type SetupValues,
} from './setup-contract'

const values: SetupValues = {
  installation_credential: 'synthetic-credential',
  site_name: 'Test site',
  public_url: 'https://example.test',
  username: 'admin',
  password: 'TestPassword1!',
  code: '123456',
}

describe('安装向导', () => {
  it('只接受无路径和凭据的 HTTP 或 HTTPS 地址', () => {
    expect(validPublicUrl(values.public_url)).toBe(true)
    for (const url of [
      'file:///tmp/test',
      'https://user@example.test',
      'https://example.test/path',
      'https://example.test?query=1',
      '',
    ]) {
      expect(validPublicUrl(url)).toBe(false)
    }
  })

  it('按部署模式创建请求，各模式均不提交客户组织', () => {
    expect(setupRequest('saas-platform', values)).toMatchObject({
      mode: 'platform',
      deployment_mode: 'saas-platform',
      site_name: values.site_name,
    })
    for (const mode of [
      'saas-platform',
      'standalone-admin',
      'standalone-iam',
      'standalone-pki',
    ] as const) {
      expect(setupRequest(mode, values)).not.toHaveProperty('organization_name')
    }
  })

  it('生成验证器密钥并仅在启用时发送验证码', () => {
    const secret = createTotpSecret()
    expect(/^[A-Z2-7]{32}$/.test(secret)).toBe(true)
    expect(createTotpSecret() !== secret).toBe(true)
    const uri = new URL(totpSetupUri(secret, '站'.repeat(200), '人'.repeat(200)))
    expect(uri.searchParams.get('secret') === secret).toBe(true)
    expect(uri.toString().length).toBeLessThan(1000)
    const request = setupRequest('standalone-admin', values, secret)
    expect(
      'totp' in request && request.totp?.secret === secret && request.totp.code === values.code,
    ).toBe(true)
    expect(setupRequest('standalone-admin', values)).not.toHaveProperty('totp')
    expect(invalidSetupFields('mfa', { ...values, code: '12' }, true)).toEqual(['code'])
    expect(invalidSetupFields('mfa', { ...values, code: '' }, false)).toEqual([])
  })
})
