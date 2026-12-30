import { m } from '@/paraglide/messages.js'

import type { ApplicationKind, ApplicationStatus } from './organization-application-contracts'

export const applicationKindLabels: Record<ApplicationKind, () => string> = {
  web: m.keylo_applications_web,
  api: m.keylo_applications_api,
  worker: m.keylo_applications_worker,
}
export const applicationStatusLabels: Record<ApplicationStatus, () => string> = {
  active: m.keylo_applications_active,
  disabled: m.keylo_applications_disabled,
  archived: m.keylo_applications_archived,
}
