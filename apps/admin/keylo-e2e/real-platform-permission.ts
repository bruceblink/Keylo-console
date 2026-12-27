import { execFile } from 'node:child_process'

import { required } from './real-org-browser'

type Action = 'revoke' | 'restore'
type Permission = 'audit' | 'accounts'

/** 只在隔离测试库调用专用入口，避免输出连接配置和子进程日志。 */
export async function changePlatformPermission(permission: Permission, action: Action) {
  const cwd = required('KEYLO_E2E_KEYLO_DIR')
  const testName =
    action === 'revoke' ? 'revoke_platform_audit_fixture' : 'restore_platform_audit_fixture'
  const variable =
    permission === 'accounts'
      ? 'KEYLO_E2E_PLATFORM_ACCOUNTS_ACTION'
      : 'KEYLO_E2E_PLATFORM_AUDIT_ACTION'
  const code = await new Promise<number>((resolve) => {
    execFile(
      'cargo',
      [
        'test',
        '--offline',
        '--locked',
        '--test',
        'real_keylo_console_business_fixture',
        testName,
        '--',
        '--ignored',
        '--exact',
      ],
      {
        cwd,
        env: { ...process.env, [variable]: action },
        timeout: 120_000,
        maxBuffer: 2 * 1024 * 1024,
      },
      (error, stdout) => {
        if (error) {
          resolve(typeof error.code === 'number' ? error.code : -1)
          return
        }
        // cargo 在没有匹配测试时也会返回 0。
        const executed =
          stdout.includes(`test ${testName} ... ok`) && stdout.includes('1 passed; 0 failed')
        resolve(executed ? 0 : -2)
      },
    )
  })
  if (code !== 0) {
    process.stderr.write(`平台权限测试操作失败，退出码 ${code}\n`)
    throw new Error('平台权限测试操作失败')
  }
}
