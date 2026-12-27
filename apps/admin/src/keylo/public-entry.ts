const authorizationFields = [
  'response_type',
  'client_id',
  'redirect_uri',
  'scope',
  'state',
  'nonce',
  'code_challenge',
  'code_challenge_method',
] as const
const requiredFields = authorizationFields.filter((field) => field !== 'state')

export type PublicEntry =
  | { kind: 'oidc'; fields: [string, string][] }
  | { kind: 'reset'; token?: string }
  | { kind: 'verify'; token: string }
  | { kind: 'invalid' }

function uniqueFields(hash: string, allowed: readonly string[]) {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash
  const params = new URLSearchParams(raw)
  if (params.toString() !== raw) {
    return undefined
  }
  const seen = new Set<string>()
  for (const [key] of params) {
    if (!allowed.includes(key) || seen.has(key)) {
      return undefined
    }
    seen.add(key)
  }
  return params
}

export function parsePublicEntry(
  path: string,
  search: string,
  hash: string,
): PublicEntry | undefined {
  if (
    !['/oidc/authorize', '/account/password-reset', '/account/email-verification'].includes(path)
  ) {
    return undefined
  }
  if (search) {
    return { kind: 'invalid' }
  }
  if (path === '/oidc/authorize') {
    const params = uniqueFields(hash, authorizationFields)
    if (!params || requiredFields.some((key) => !params.get(key))) {
      return { kind: 'invalid' }
    }
    return { kind: 'oidc', fields: [...params.entries()] }
  }
  if (path === '/account/password-reset' && !hash) {
    return { kind: 'reset' }
  }
  const params = uniqueFields(hash, ['token'])
  const token = params?.get('token')
  if (!token) {
    return { kind: 'invalid' }
  }
  return path === '/account/password-reset' ? { kind: 'reset', token } : { kind: 'verify', token }
}

/** 在任何页面请求前清除片段。只有公共交接路径会修改地址。 */
export function consumePublicEntry(
  location: Pick<Location, 'pathname' | 'search' | 'hash'>,
  history: Pick<History, 'state' | 'replaceState'>,
) {
  const entry = parsePublicEntry(location.pathname, location.search, location.hash)
  if (entry && (location.hash || location.search)) {
    history.replaceState(history.state, '', location.pathname)
  }
  return entry
}
