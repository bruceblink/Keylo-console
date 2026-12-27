import { ChartContainer, type ChartConfig } from '@/components/ui/chart'
import { m } from '@/paraglide/messages.js'
import { useId } from 'react'
import { Area, CartesianGrid, ComposedChart, Line, XAxis, YAxis } from 'recharts'

import { type DashboardMetrics, type PlatformDashboardMetrics } from './dashboard-contracts'

const config = {
  success: { label: m.keylo_dashboard_success(), color: 'var(--chart-1)' },
  failed: { label: m.keylo_dashboard_failed(), color: 'var(--chart-2)' },
  denied: { label: m.keylo_dashboard_denied(), color: 'var(--chart-3)' },
} satisfies ChartConfig

/** 绘制已授权平台或组织的审计分桶数据。数据表由外层组件提供。 */
export function OrganizationDashboardChart({
  data,
}: {
  data: DashboardMetrics | PlatformDashboardMetrics
}) {
  const gradient = `trend-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const points = data.buckets.map((bucket) => ({
    start: bucket.start,
    success: bucket.current.success,
    failed: bucket.current.failed,
    denied: bucket.current.denied,
  }))
  return (
    <div aria-hidden="true" className="min-w-0">
      <ChartContainer config={config} className="aspect-auto h-48 w-full sm:h-60">
        <ComposedChart
          data={points}
          accessibilityLayer={false}
          margin={{ left: 0, right: 12, top: 8 }}
        >
          <defs>
            <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.25} />
              <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis
            dataKey="start"
            tickFormatter={(value: string) => value.slice(5, 10)}
            tickLine={false}
            axisLine={false}
            minTickGap={32}
          />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={36} />
          <Area
            dataKey="success"
            stroke="var(--chart-1)"
            fill={`url(#${gradient})`}
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
          <Line
            dataKey="failed"
            stroke="var(--chart-2)"
            strokeWidth={2}
            strokeDasharray="5 4"
            dot={false}
            isAnimationActive={false}
          />
          {data.scope === 'organization' && (
            <Line
              dataKey="denied"
              stroke="var(--chart-3)"
              strokeWidth={2}
              strokeDasharray="2 4"
              dot={false}
              isAnimationActive={false}
            />
          )}
        </ComposedChart>
      </ChartContainer>
    </div>
  )
}
