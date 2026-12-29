import { execFileSync } from 'node:child_process'
import { appendFileSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

type Checks = {
  static: boolean
  unit: boolean
  build: boolean
  browser: boolean
  e2e: boolean
  devConfig: boolean
}

const none: Checks = {
  static: false,
  unit: false,
  build: false,
  browser: false,
  e2e: false,
  devConfig: false,
}
const full: Checks = {
  static: true,
  unit: true,
  build: true,
  browser: true,
  e2e: true,
  devConfig: true,
}

/** 禁用 Git 重命名检测后，改名的两端会分别出现在路径列表中。 */
export function parsePaths(output: string): string[] {
  if (!output) {
    return []
  }
  const paths = output.split('\0')
  if (paths.pop() !== '' || paths.some((path) => !path || path.includes('\uFFFD'))) {
    throw new Error('Invalid Git paths')
  }
  return paths
}

function add(checks: Checks, flags: (keyof Checks)[]) {
  for (const flag of flags) {
    checks[flag] = true
  }
}

/** 未识别路径和缺少比较基准时，保留该事件的全部检查。 */
export function selectChecks(event: string, paths: string[] | undefined): Checks {
  if (event === 'schedule') {
    return { ...none }
  }
  const pr = event === 'pull_request'
  const baseline = { ...full, browser: pr, e2e: pr }
  if (!['pull_request', 'push'].includes(event) || !paths) {
    return baseline
  }
  const checks = { ...none, static: true }
  for (const path of paths) {
    if (/\.(?:md|mdx)$/.test(path)) {
      continue
    }
    // 这些真实服务用例不由 mock 项目加载。real-org 和 real-viewport 仍有共享引用。
    if (/^apps\/admin\/keylo-e2e\/(?:real\.e2e|real-(?:platform|business)-[^/]+)\.ts$/.test(path)) {
      continue
    }
    if (
      path.startsWith('apps/admin/keylo-e2e/') ||
      path === 'apps/admin/playwright.keylo.config.ts'
    ) {
      if (pr) {
        add(checks, ['build', 'e2e'])
      }
    } else if (/^apps\/admin\/src\/.*\.browser\.test\.tsx?$/.test(path)) {
      if (pr) {
        add(checks, ['browser'])
      }
    } else if (
      /^(?:apps\/admin\/src|libs\/contract\/src)\/.*\.test\.ts$/.test(path) ||
      /^apps\/admin\/src\/.*\.test\.tsx$/.test(path) ||
      path === 'scripts/oxlint-verluma-plugin.test.mjs'
    ) {
      add(checks, ['unit'])
    } else if (/^scripts\/dev\/.*\.test\.ts$/.test(path)) {
      add(checks, ['devConfig'])
    } else if (/\.test\.[^/]+$/.test(path)) {
      return baseline
    } else if (
      path.startsWith('apps/admin/src/') ||
      path.startsWith('apps/admin/messages/') ||
      path.startsWith('apps/admin/public/') ||
      path.startsWith('libs/contract/src/') ||
      path === 'apps/admin/index.html'
    ) {
      add(checks, ['unit', 'build'])
      if (pr) {
        add(checks, ['browser', 'e2e'])
      }
    } else {
      return baseline
    }
  }
  return checks
}

function sha(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{40}$/.test(value) || /^0+$/.test(value)) {
    throw new Error('Unavailable comparison base')
  }
  return value
}

function git(...args: string[]): string {
  return execFileSync('git', args, {
    stdio: ['ignore', 'pipe', 'ignore'],
    maxBuffer: 16 * 1024 * 1024,
  }).toString('utf8')
}

function changedPaths(event: string): string[] | undefined {
  try {
    const payload = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH!, 'utf8'))
    let base: string
    let head: string
    if (event === 'pull_request') {
      head = sha(git('rev-parse', 'HEAD').trim())
      if (sha(git('rev-parse', 'HEAD^2').trim()) !== sha(payload.pull_request.head.sha)) {
        return undefined
      }
      base = sha(git('rev-parse', 'HEAD^1').trim())
    } else if (event === 'push') {
      base = sha(payload.before)
      head = sha(payload.after)
    } else {
      return undefined
    }
    return parsePaths(git('diff', '--name-only', '--no-renames', '-z', base, head, '--'))
  } catch {
    return undefined
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const event =
    process.env.GITHUB_REF_TYPE === 'tag' ? 'tag' : (process.env.GITHUB_EVENT_NAME ?? 'unknown')
  const checks = selectChecks(event, changedPaths(event))
  const output = Object.entries(checks)
    .map(([key, value]) => `${key}=${value}\n`)
    .join('')
  if (!process.env.GITHUB_OUTPUT) {
    throw new Error('Missing GitHub output path')
  }
  appendFileSync(process.env.GITHUB_OUTPUT, output)
  process.stdout.write(output)
}
