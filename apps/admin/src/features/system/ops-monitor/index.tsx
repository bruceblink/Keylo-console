import { DashboardShell } from '@/components/shells/dashboard-shell'

import { CacheSection } from './cache-section'
import { RuntimeSection } from './runtime-section'

/**
 * 系统运行与缓存监控页展示运行态、健康探针和受控缓存。
 */
export function OpsMonitorPage() {
  return (
    <DashboardShell>
      <RuntimeSection />
      <CacheSection />
    </DashboardShell>
  )
}
