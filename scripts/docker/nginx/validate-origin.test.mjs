import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const validator = fileURLToPath(new URL('./validate-origin.sh', import.meta.url))

function validate(origin) {
  return spawnSync(
    'sh',
    ['-c', '. "$1"; validate_keylo_api_origin "$2"', 'sh', validator, origin],
    {
      encoding: 'utf8',
    },
  ).status
}

void test('仅允许无路径和凭据的 HTTP 来源', () => {
  for (const origin of ['http://keylo:2345', 'http://127.0.0.1', 'http://keylo.internal:80']) {
    assert.equal(validate(origin), 0)
  }
  for (const origin of [
    '',
    'https://keylo:2345',
    'http://user@keylo',
    'http://keylo/',
    'http://keylo/path',
    'http://keylo?query',
    'http://keylo#fragment',
    'http://keylo;return 200;',
    'http://keylo\ninclude x;',
    'http://keylo:0',
    'http://keylo:65536',
    'http://keylo:123456',
    'http://keylo:1:2',
    'http://-keylo',
    'http://keylo-',
    'http://keylo..internal',
    'http://keylo.',
    'http://:80',
    'http://[::1]:2345',
  ]) {
    assert.notEqual(validate(origin), 0)
  }
})
