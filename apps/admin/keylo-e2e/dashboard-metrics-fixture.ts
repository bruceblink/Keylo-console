import type { Request } from '@playwright/test'

// 两个时间段各有两条成功记录，用于验证并列峰值及图表布局。
export function trendMetrics(request: Request) {
  const url = new URL(request.url())
  const range = url.searchParams.get('range') ?? '30d'
  const scope = url.pathname.includes('/platform/') ? 'platform' : 'organization'
  const days = range === '7d' ? 7 : range === '13w' ? 91 : 30
  const width = (range === '13w' ? 7 : 1) * 86_400_000
  const end = Date.parse('2026-12-27T12:00:00Z')
  const start = end - days * 86_400_000
  const iso = (value: number) => new Date(value).toISOString()
  const counts = (total: number) => ({ total, success: total, failed: 0, denied: 0, system: 0 })
  const size = (days * 86_400_000) / width
  const peaks = range === '30d' ? [13, 16, 25, 28] : [2, 5]
  return {
    status: 200,
    json: {
      scope,
      ...(scope === 'organization' ? { organization_id: 'org-first' } : {}),
      range,
      status: 'available',
      basis: 'recorded_audit_events',
      coverage: 'unknown',
      observed_at: iso(end),
      window_start: iso(start),
      previous_start: iso(start - days * 86_400_000),
      current: counts(peaks.length * 2),
      previous: counts(0),
      buckets: Array.from({ length: size }, (_, index) => ({
        start: iso(start + index * width),
        end: iso(start + (index + 1) * width),
        current: counts(peaks.includes(index) ? 2 : 0),
        previous: counts(0),
      })),
    },
  }
}
