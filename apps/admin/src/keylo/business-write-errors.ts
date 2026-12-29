import type { BusinessResource } from './business-write'
import { KeyloError } from './client'
import { refreshSession } from './session-actions'

/** 缺少本人 TOTP 也返回 403。刷新会话以区分权限撤销。 */
export async function handleBusinessWriteError(
  resource: BusinessResource,
  error: unknown,
  handleError: (error: unknown) => Promise<void>,
) {
  if (
    (resource === 'identity-sources' || resource === 'certificate-revocation') &&
    error instanceof KeyloError &&
    error.status === 403
  ) {
    try {
      await refreshSession(true)
      return
    } catch {
      await handleError(error)
      return
    }
  }
  await handleError(error)
}
