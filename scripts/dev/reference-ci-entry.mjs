import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'

// 仅在独立 Docker 验收构建层替换入口，产品源码及默认镜像不变。
export function referenceCiEntry(html) {
  const product = '<script type="module" src="/src/keylo-main.tsx"></script>'
  const reference = '<script type="module" src="/src/main.tsx"></script>'
  assert.equal(html.split(product).length, 2, '必须存在唯一产品入口')
  assert.ok(!html.includes(reference), '原入口不得已包含参考入口')
  return html.replace(product, reference)
}

if (import.meta.main) {
  assert.equal(process.argv.length, 3)
  const file = process.argv[2]
  writeFileSync(file, referenceCiEntry(readFileSync(file, 'utf8')))
}
