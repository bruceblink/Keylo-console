import assert from 'node:assert/strict'
import test from 'node:test'

import { parsePaths, selectChecks } from './select-checks.ts'

const none = {
  static: false,
  unit: false,
  build: false,
  browser: false,
  e2e: false,
  devConfig: false,
}
const base = { ...none, static: true }
const full = { static: true, unit: true, build: true, browser: true, e2e: true, devConfig: true }
const nonPr = { ...full, browser: false, e2e: false }

void test('Git paths preserve both sides of renames and deleted paths', () => {
  assert.deepEqual(parsePaths('old.ts\0new.ts\0deleted.ts\0a b.ts\0'), [
    'old.ts',
    'new.ts',
    'deleted.ts',
    'a b.ts',
  ])
  assert.throws(() => parsePaths('unterminated'))
  assert.throws(() => parsePaths('bad\uFFFD\0'))
})

void test('test-only changes select their own suites', () => {
  assert.deepEqual(selectChecks('pull_request', ['apps/admin/src/keylo/a.test.ts']), {
    ...base,
    unit: true,
  })
  assert.deepEqual(selectChecks('pull_request', ['apps/admin/src/keylo/a.browser.test.tsx']), {
    ...base,
    browser: true,
  })
  assert.deepEqual(selectChecks('pull_request', ['apps/admin/keylo-e2e/a.ts']), {
    ...base,
    build: true,
    e2e: true,
  })
  assert.deepEqual(selectChecks('push', ['apps/admin/keylo-e2e/a.ts']), base)
  assert.deepEqual(selectChecks('push', ['apps/admin/playwright.keylo.config.ts']), base)
  assert.deepEqual(selectChecks('push', ['apps/admin/keylo-e2e/a.ts', 'apps/admin/src/page.tsx']), {
    ...base,
    unit: true,
    build: true,
  })
  assert.deepEqual(selectChecks('pull_request', ['scripts/dev/keylo-proxy.test.ts']), {
    ...base,
    devConfig: true,
  })
  assert.deepEqual(selectChecks('pull_request', ['apps/admin/src/keylo/a.test.js']), full)
})

void test('product and mixed changes take the union with event-appropriate fallback', () => {
  assert.deepEqual(selectChecks('pull_request', ['apps/admin/src/page.tsx']), {
    ...full,
    devConfig: false,
  })
  assert.deepEqual(selectChecks('push', ['apps/admin/src/page.tsx']), {
    ...nonPr,
    devConfig: false,
  })
  assert.deepEqual(
    selectChecks('pull_request', [
      'apps/admin/src/a.test.ts',
      'apps/admin/src/b.browser.test.tsx',
      'apps/admin/keylo-e2e/c.ts',
    ]),
    { ...full, devConfig: false },
  )
  assert.deepEqual(selectChecks('pull_request', ['unknown-tool']), full)
  assert.deepEqual(selectChecks('pull_request', undefined), full)
  assert.deepEqual(selectChecks('pull_request', ['apps/admin/vite.config.ts']), full)
  const mixed = ['.github/actions/frontend-setup/action.yml', 'apps/admin/src/page.tsx']
  assert.deepEqual(selectChecks('push', mixed), nonPr)
  assert.deepEqual(selectChecks('pull_request', mixed), full)
  assert.deepEqual(selectChecks('push', undefined), nonPr)
})

void test('real-only tests skip mock suites while shared helpers retain them', () => {
  const real = [
    'apps/admin/keylo-e2e/real.e2e.ts',
    'apps/admin/keylo-e2e/real-platform-accounts.ts',
    'apps/admin/keylo-e2e/real-business-dashboard.ts',
  ]
  assert.deepEqual(selectChecks('pull_request', real), base)
  for (const path of [
    'apps/admin/keylo-e2e/real-org-browser.ts',
    'apps/admin/keylo-e2e/real-org-diagnostics.ts',
    'apps/admin/keylo-e2e/real-org-navigation.ts',
    'apps/admin/keylo-e2e/real-viewport.ts',
    'apps/admin/playwright.keylo.config.ts',
  ]) {
    assert.deepEqual(selectChecks('pull_request', [path]), { ...base, build: true, e2e: true })
  }
  assert.deepEqual(
    selectChecks('pull_request', [...real, 'apps/admin/keylo-e2e/contract.e2e.ts']),
    {
      ...base,
      build: true,
      e2e: true,
    },
  )
  assert.deepEqual(selectChecks('pull_request', [...real, 'apps/admin/src/page.tsx']), {
    ...full,
    devConfig: false,
  })
})

void test('scheduled history scans do not select frontend checks', () => {
  assert.deepEqual(selectChecks('schedule', undefined), none)
  assert.deepEqual(selectChecks('workflow_dispatch', undefined), nonPr)
  assert.deepEqual(selectChecks('tag', undefined), nonPr)
})
