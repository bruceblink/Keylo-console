import { describe, expect, it, vi } from 'vitest'

import { consumePublicEntry, parsePublicEntry } from './public-entry'

const fields = new URLSearchParams({
  response_type: 'code',
  client_id: 'client',
  redirect_uri: 'https://client.example/callback',
  scope: 'openid profile',
  nonce: 'nonce',
  code_challenge: 'challenge',
  code_challenge_method: 'S256',
})

describe('公共页面链接', () => {
  it('只接收完整且无重复的授权字段', () => {
    expect(parsePublicEntry('/oidc/authorize', '', `#${fields}`)).toEqual({
      kind: 'oidc',
      fields: [...fields],
    })
    for (const extra of [
      '&username=other',
      '&client_id=other',
      '&redirect_uri=https%3A%2F%2Fevil.example',
    ]) {
      expect(parsePublicEntry('/oidc/authorize', '', `#${fields}${extra}`)).toEqual({
        kind: 'invalid',
      })
    }
    const missing = new URLSearchParams(fields)
    missing.delete('nonce')
    expect(parsePublicEntry('/oidc/authorize', '', `#${missing}`)).toEqual({ kind: 'invalid' })
    expect(parsePublicEntry('/oidc/authorize', '?client_id=other', `#${fields}`)).toEqual({
      kind: 'invalid',
    })
  })

  it('拒绝额外字段、重复 token 和不规范编码', () => {
    expect(parsePublicEntry('/account/password-reset', '', '')).toEqual({ kind: 'reset' })
    expect(parsePublicEntry('/account/email-verification', '', '#token=abc')).toEqual({
      kind: 'verify',
      token: 'abc',
    })
    for (const hash of ['#token=abc&token=def', '#token=abc&next=evil', '#token=%ZZ', '']) {
      expect(parsePublicEntry('/account/email-verification', '', hash)).toEqual({ kind: 'invalid' })
    }
    expect(parsePublicEntry('/other', '', '#token=abc')).toBeUndefined()
  })

  it('读取公共片段后立即从地址栏移除', () => {
    const replaceState = vi.fn<History['replaceState']>()
    const location = {
      pathname: '/account/password-reset',
      search: '',
      hash: '#token=abc',
    }
    const history = { state: null, replaceState }
    expect(consumePublicEntry(location, history)).toEqual({ kind: 'reset', token: 'abc' })
    expect(replaceState).toHaveBeenCalledWith(null, '', '/account/password-reset')
  })
})
