import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { browserTestOnly, ciChecks, readMatrixChanges, uiChecks } from './ci.mjs'
import { referenceCiEntry } from './reference-ci-entry.mjs'

const change = (path, status = 'M') => ({ path, status })
const browser = change('apps/admin/src/components/admin-components.browser.test.tsx')
const e2e = change('apps/admin/e2e/departments.spec.ts', 'A')

await test('only browser or E2E test edits can omit backend work', () => {
  for (const changes of [[browser], [browser, e2e, change('docs/testing.md')], [e2e]]) {
    assert.equal(browserTestOnly(changes), true)
    assert.deepEqual(ciChecks(changes), {
      full: false,
      units: false,
      tools: false,
      buildNative: false,
      native: false,
      pdf: false,
      matrixNative: false,
      legacyDeployment: false,
    })
  }
})

await test('unknown, deleted, setup, fixture, production, configuration, shared changes and missing diff stay full', () => {
  for (const changes of [
    undefined,
    [],
    [change('docs/testing.md')],
    [change(browser.path, 'D')],
    [browser, change('apps/admin/e2e/auth.setup.spec.ts')],
    [browser, change('apps/admin/e2e/fixtures/mock-api.ts')],
    [browser, change('apps/admin/src/components/data-table.tsx')],
    [browser, change('libs/contract/src/domains/users/index.ts')],
    [browser, change('apps/admin/playwright.config.ts')],
    [browser, change('apps/admin/vitest.browser.config.ts')],
    [browser, change('.github/workflows/ci.yml')],
    [browser, change('unknown.txt')],
  ]) {
    assert.equal(browserTestOnly(changes), false)
    const plan = ciChecks(changes)
    assert.equal(plan.units, true)
    assert.equal(plan.buildNative, true)
    assert.equal(plan.pdf, true)
  }
})

await test('malformed CI diff fails closed and valid null-delimited diff retains status', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'console-ci-test-'))
  try {
    const path = join(dir, 'changes')
    await writeFile(path, 'M\0' + browser.path + '\0A\0' + e2e.path + '\0')
    assert.deepEqual(await readMatrixChanges(path), [browser, e2e])
    await Promise.all(
      ['M\0', 'M\0' + browser.path, 'R100\0x\0y\0', ''].map(async (invalid, index) => {
        const invalidPath = join(dir, 'invalid-' + index)
        await writeFile(invalidPath, invalid)
        const changes = await readMatrixChanges(invalidPath)
        assert.equal(changes, undefined)
        assert.equal(ciChecks(changes).units, true)
      }),
    )
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

await test('CI selection or workflow changes require the complete browser and end-to-end suite', async () => {
  const expected = [
    ['--filter', '@likanug-console/admin', 'test:browser'],
    ['--filter', '@likanug-console/admin', 'test:e2e'],
  ]
  const plans = await Promise.all([
    uiChecks(undefined),
    uiChecks([change('.github/workflows/ci.yml')]),
    uiChecks([change('scripts/dev/ci.mjs')]),
    uiChecks([change('scripts/dev/ci.test.mjs')]),
  ])
  plans.forEach((plan) => assert.deepEqual(plan, expected))
})

await test('legacy deployment probes use the database and roles created by init.sql', async () => {
  const read = (path) => readFile(new URL(path, import.meta.url), 'utf8')
  const init = await read('../deploy/compose/init.sql')
  const [, database, owner] = init.match(/CREATE DATABASE (\w+) OWNER (\w+);/)
  const [, app] = init.match(new RegExp(`GRANT CONNECT ON DATABASE ${database} TO (\\w+);`))
  const paths = [
    ['../docker/smoke-api.ts', 2],
    ['../deploy/compose/compose.yml', 3],
  ]
  const probes = await Promise.all(
    paths.map(async ([path, expected]) => ({ path, expected, text: await read(path) })),
  )
  for (const { path, expected, text } of probes) {
    const connections = [
      ...text.matchAll(/DATABASE_(MIGRATE_)?URL[:=]\s*postgres:\/\/([^:]+):[^@]+@[^/]+\/([\w-]+)/g),
    ]
    assert.equal(connections.length, expected, path)
    for (const [, migration, role, name] of connections) {
      assert.equal(name, database, path)
      assert.equal(role, migration ? owner : app, path)
    }
  }
  const verify = await read('../deploy/verify.mjs')
  assert.match(verify, new RegExp(`'psql',\\s*'-U',\\s*'postgres',\\s*'-d',\\s*'${database}'`))
})

await test('admin image includes the product Vite proxy configuration dependency', async () => {
  const [config, dockerfile] = await Promise.all([
    readFile(new URL('../../apps/admin/vite.config.ts', import.meta.url), 'utf8'),
    readFile(new URL('../../apps/admin/Dockerfile', import.meta.url), 'utf8'),
  ])
  const dependency = '../../scripts/dev/keylo-proxy.ts'
  assert.ok(config.includes(`from '${dependency}'`))
  const build = dockerfile.indexOf('RUN pnpm --filter @likanug-console/admin build')
  assert.ok(build > 0)
  assert.match(
    dockerfile.slice(0, build),
    /^COPY scripts\/dev\/keylo-proxy\.ts scripts\/dev\/keylo-proxy\.ts$/m,
  )
})

await test('legacy cold recovery uses an explicitly isolated reference UI image', async () => {
  const read = (path) => readFile(new URL(path, import.meta.url), 'utf8')
  const [dockerfile, workflow, verify, index] = await Promise.all([
    read('../../apps/admin/Dockerfile'),
    read('../../.github/workflows/ci.yml'),
    read('../deploy/verify.mjs'),
    read('../../apps/admin/index.html'),
  ])
  assert.match(index, /src="\/src\/keylo-main\.tsx"/)
  assert.doesNotMatch(index, /src="\/src\/main\.tsx"/)
  assert.match(dockerfile, /^FROM .* AS reference-ci-builder$/m)
  assert.match(dockerfile, /^FROM .* AS reference-ci$/m)
  assert.match(dockerfile, /LABEL io\.keylo\.console\.reference-ci="true"/)
  assert.match(dockerfile, /COPY --from=reference-ci-builder .*\/dist /)
  const product = dockerfile.slice(dockerfile.lastIndexOf('FROM '))
  assert.match(product, /AS runner\n/)
  assert.match(product, /COPY --from=builder .*\/dist /)
  assert.doesNotMatch(product, /reference-ci/)
  assert.match(
    workflow,
    /docker build -f apps\/admin\/Dockerfile --target reference-ci -t likanug-console-admin-reference:ci/,
  )
  assert.match(verify, /default: 'likanug-console-admin-reference:ci'/)
  assert.match(verify, /io\.keylo\.console\.reference-ci/)
  assert.match(workflow, /docker build -f apps\/admin\/Dockerfile -t likanug-console-admin:ci/)
  assert.equal(
    workflow.match(
      /github\.event_name == 'workflow_dispatch' \|\| github\.ref_type == 'tag' \|\| steps\.plan\.outputs\.legacyDeployment == 'true'/g,
    )?.length,
    2,
  )
})

await test('reference entry replaces only the actual product module and rejects ambiguous input', async () => {
  const index = await readFile(new URL('../../apps/admin/index.html', import.meta.url), 'utf8')
  const product = '<script type="module" src="/src/keylo-main.tsx"></script>'
  const reference = '<script type="module" src="/src/main.tsx"></script>'
  const selected = referenceCiEntry(index)
  assert.equal(selected, index.replace(product, reference))
  assert.equal(selected.replace(reference, product), index)
  assert.throws(() => referenceCiEntry(selected), /唯一产品入口/)
  assert.throws(() => referenceCiEntry(index + product), /唯一产品入口/)
  assert.throws(() => referenceCiEntry(index + reference), /不得已包含参考入口/)
})

await test('deployment-sensitive PRs require full legacy smoke and recovery; unrelated edits stay fast', () => {
  const required = [
    undefined,
    [],
    [change('.github/workflows/ci.yml')],
    [change('Dockerfile')],
    [change('apps/admin/Dockerfile')],
    [change('scripts/dev/reference-ci-entry.mjs', 'A')],
    [change('scripts/deploy/compose/compose.yml')],
    [change('scripts/deploy/verify.mjs')],
    [change('scripts/docker/smoke-api.ts', 'D')],
    [change('apps/api/dev/deployment-check.mjs')],
    [change('pnpm-lock.yaml')],
  ]
  for (const changes of required) {
    assert.equal(
      ciChecks(changes).legacyDeployment,
      true,
      JSON.stringify(changes) ?? 'missing diff',
    )
  }
  for (const changes of [
    [change('docs/testing.md')],
    [change('scripts/deploy/README.md'), change('apps/admin/src/keylo/client.ts')],
    [browser],
    [change('apps/admin/src/keylo/client.ts')],
    [change('apps/api/src/features/users/service.ts')],
  ]) {
    assert.equal(ciChecks(changes).legacyDeployment, false, JSON.stringify(changes))
  }
  const workflow = ciChecks([change('.github/workflows/ci.yml')])
  assert.equal(workflow.units, true)
  assert.equal(workflow.buildNative, true)
})
