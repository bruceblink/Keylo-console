import { installationRecoveryResultSchema } from './account-totp-recovery-contracts'
import { KeyloError } from './client'
import { isConsolePath, type ConsolePath } from './console-routes'
import { type Bootstrap, type InstallationRequest } from './contracts'

const protectedPaths = ['/dashboard', '/setup/account', '/inbox/announcements', '/inbox'] as const

export type ProtectedPath = (typeof protectedPaths)[number] | ConsolePath

export function isProtectedPath(value: string | null | undefined): value is ProtectedPath {
  return (
    typeof value === 'string' &&
    (isConsolePath(value) || protectedPaths.some((path) => path === value))
  )
}

export function safeReturn(value: string | null | undefined): ProtectedPath {
  return isProtectedPath(value) ? value : '/dashboard'
}

interface InstallationClient {
  install(input: InstallationRequest): Promise<unknown>
  bootstrap(): Promise<Bootstrap>
}

/** 安装只提交一次。成功或结果可能未知时，读取入口确认实际状态。 */
export async function installAndCheck(client: InstallationClient, input: InstallationRequest) {
  let lostCodes = false
  try {
    const result = installationRecoveryResultSchema.safeParse(await client.install(input))
    if (result.success && result.data.recovery_codes && 'totp' in input && input.totp) {
      return { kind: 'recovery' as const, codes: result.data.recovery_codes }
    }
    lostCodes = Boolean('totp' in input && input.totp)
  } catch (error) {
    if (
      !(error instanceof KeyloError) ||
      error.code === 'client_upgrade_required' ||
      (error.status > 0 && error.status < 500 && error.status !== 409)
    ) {
      throw error
    }
    lostCodes = Boolean('totp' in input && input.totp)
  }
  try {
    return { kind: 'checked' as const, bootstrap: await client.bootstrap(), lostCodes }
  } catch {
    throw new KeyloError(0, { code: 'installation_unknown', message: '', request_id: '' })
  }
}
