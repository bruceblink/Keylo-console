import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { readBusinessScope } from './business-read'
import { keyloClient } from './client'
import type { CertificateStatus } from './platform-certificate-contracts'
import type { RenewalAlertSeverity } from './platform-certificate-renewal-alert-contracts'
import { useKeylo } from './store'

const path = '/platform/certificates'

/** 两个视图分别保存筛选与分页。仅当前视图发起请求。 */
export function usePlatformCertificateLists() {
  const version = useKeylo((state) => state.scopeVersion)
  const [alerts, setAlerts] = useState(false)
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<CertificateStatus>()
  const [alertPage, setAlertPage] = useState(1)
  const [days, setDays] = useState(30)
  const [severity, setSeverity] = useState<RenewalAlertSeverity>()
  const params = { page, page_size: 20, status }
  const query = useQuery({
    queryKey: ['keylo', 'platform', 'certificates', version, params],
    queryFn: ({ signal }) =>
      readBusinessScope(() => keyloClient.listPlatformCertificates(params, signal), version, path),
    enabled: !alerts,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const alertParams = { page: alertPage, page_size: 20, within_days: days, severity }
  const alertQuery = useQuery({
    queryKey: ['keylo', 'platform', 'certificate-renewal-alerts', version, alertParams],
    queryFn: ({ signal }) =>
      readBusinessScope(
        () => keyloClient.listPlatformCertificateRenewalAlerts(alertParams, signal),
        version,
        path,
      ),
    enabled: alerts,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  function changeStatus(value: CertificateStatus | undefined) {
    setStatus(value)
    setPage(1)
  }
  function changeDays(value: number) {
    setDays(value)
    setAlertPage(1)
  }
  function changeSeverity(value: RenewalAlertSeverity | undefined) {
    setSeverity(value)
    setAlertPage(1)
  }
  return {
    alerts,
    setAlerts,
    query,
    alertQuery,
    status,
    changeStatus,
    setPage,
    days,
    changeDays,
    severity,
    changeSeverity,
    setAlertPage,
  }
}
