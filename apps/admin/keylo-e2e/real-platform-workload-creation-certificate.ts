import { execFile } from 'node:child_process'
import { X509Certificate } from 'node:crypto'
import { promisify } from 'node:util'

const run = promisify(execFile)

// 只使用本机 OpenSSL 3。显式指定路径时，不回退到其他程序。
async function openssl3() {
  const candidates = process.env.KEYLO_E2E_OPENSSL3
    ? [process.env.KEYLO_E2E_OPENSSL3]
    : ['/opt/homebrew/opt/openssl@3/bin/openssl', '/usr/local/opt/openssl@3/bin/openssl', 'openssl']
  const versions = await Promise.all(
    candidates.map(async (executable) => {
      try {
        const { stdout } = await run(executable, ['version'], { timeout: 5000 })
        return stdout.startsWith('OpenSSL 3.') ? executable : undefined
      } catch {
        return undefined
      }
    }),
  )
  const executable = versions.find((version) => version !== undefined)
  if (executable) {
    return executable
  }
  throw new Error('需要本机 OpenSSL 3')
}

/** 生成仅供测试的公开叶证书。私钥直接写入 /dev/null，不进入进程输出或文件。 */
export async function syntheticWorkloadCertificate(domain: string, path: string) {
  const uri = `spiffe://${domain}${path}`
  try {
    const executable = await openssl3()
    const { stdout } = await run(
      executable,
      [
        'req',
        '-new',
        '-x509',
        '-newkey',
        'ec',
        '-pkeyopt',
        'ec_paramgen_curve:P-256',
        '-nodes',
        '-keyout',
        '/dev/null',
        '-out',
        '/dev/stdout',
        '-days',
        '1',
        '-subj',
        '/CN=Keylo synthetic workload',
        '-addext',
        'basicConstraints=critical,CA:FALSE',
        '-addext',
        `subjectAltName=URI:${uri}`,
      ],
      { timeout: 15000, maxBuffer: 65536 },
    )
    const certificate = new X509Certificate(stdout)
    if (certificate.ca || certificate.subjectAltName !== `URI:${uri}`) {
      throw new Error('证书不符合测试要求')
    }
    return stdout.trim()
  } catch {
    throw new Error('无法生成本机测试公开叶证书')
  }
}
