import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

import { expect, it } from 'vitest'

async function lintDiagnostics(filename, examples) {
  const dir = await mkdtemp(join(tmpdir(), 'keylo-console-lint-'))
  const file = join(dir, filename)
  try {
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, examples.map(([code]) => code).join('\n'))
    const cli = fileURLToPath(import.meta.resolve('vite-plus/bin'))
    const result = spawnSync(
      process.execPath,
      [cli, 'lint', '-c', '.oxlintrc.json', '-f', 'json', file],
      {
        cwd: dirname(import.meta.dirname),
        encoding: 'utf8',
      },
    )
    const { diagnostics } = JSON.parse(result.stdout)
    const actual = diagnostics.map(({ labels, code, severity }) => [
      labels[0].span.line,
      code,
      severity,
    ])
    return { status: result.status, diagnostics: actual.sort(([a], [b]) => a - b) }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

function expectedDiagnostics(examples) {
  return {
    status: 1,
    diagnostics: examples.flatMap(([, rule, severity = 'error'], index) =>
      rule ? [rule].flat().map((code) => [index + 1, code, severity]) : [],
    ),
  }
}

it('禁止吞掉异常与无理由抑制 lint', async () => {
  const emptyCatch = 'likanug-console(no-empty-catch)'
  const examples = [
    ['export function probe(run, report, promise, fallback, method) {'],
    ['try { run() } catch {}', emptyCatch],
    ['try { run() } catch { /* 忽略 */ }', emptyCatch],
    ['try { run() } catch { return }', emptyCatch],
    ['promise.catch(() => {})', emptyCatch],
    ['promise.catch(() => undefined)', emptyCatch],
    ["promise['catch'](function () { return undefined })", emptyCatch],
    ['promise?.catch(() => void 0)', emptyCatch],
    ['try { run() } catch (error) { throw error }', 'eslint(no-useless-catch)'],
    ['try { run() } catch { return undefined }'],
    ['try { run() } catch (error) { report(error) }'],
    ['promise.catch((error) => void report(error))'],
    ['promise[method](() => undefined)'],
    ['// oxlint-disable-next-line likanug-console/no-empty-catch -- 上层另行观察同一个 Promise。'],
    ['promise.catch(() => undefined)'],
    ['}'],
  ]
  expect(await lintDiagnostics('callbacks.mjs', examples)).toEqual(expectedDiagnostics(examples))
})

it('只拦截弹窗和抽屉中的默认聚焦', async () => {
  const rule = 'likanug-console(no-default-focus)'
  const examples = [
    ['export const form = <input autoFocus />'],
    ['export const dialog = <DialogContent><div><input autoFocus /></div></DialogContent>', rule],
    ['export const sheet = <SheetPrimitive.Popup initialFocus={true} />', rule],
    [
      'export const alert = <AlertDialogContent initialFocus={false}><input autoFocus={false} /></AlertDialogContent>',
    ],
    ['export const tip = <Popover initialFocus={true} />'],
  ]
  expect(await lintDiagnostics('apps/admin/src/features/probe/view.tsx', examples)).toEqual(
    expectedDiagnostics(examples),
  )
})
