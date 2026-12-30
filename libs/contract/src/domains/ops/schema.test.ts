import { describe, expect, it } from 'vitest'

import { OPS_CACHE_MODES, OpsCacheModeSchema } from './schema.ts'

describe('缓存运行模式', () => {
  it('仅接受 PostgreSQL 和内存测试模式', () => {
    expect(OPS_CACHE_MODES).toEqual(['postgres', 'stub'])
    expect(OpsCacheModeSchema.safeParse('postgres').success).toBe(true)
    expect(OpsCacheModeSchema.safeParse('stub').success).toBe(true)
    expect(OpsCacheModeSchema.safeParse('unknown').success).toBe(false)
  })
})
