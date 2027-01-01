import { create } from 'zustand'

import { type BusinessWriteScope } from './business-access'
import { type BusinessResource } from './business-write'
import { KeyloError } from './client'
import { type Session } from './contracts'
import { isPlatformChangeResource, platformChangeResources } from './platform-change-resources'
import { useKeylo } from './store'

export type PendingReceipt = {
  id: string
  reason: 'writing' | 'unknown' | 'processing' | 'not_found' | 'expired' | 'rate_limited'
  retryAfter?: number
}

export class ReceiptAccessError extends Error {
  constructor(readonly failure: KeyloError) {
    super('无法核验操作回执')
  }
}

/** 回执读取被拒绝时保留原操作，等待权限恢复后继续查询。 */
export function protectedReceiptRead<T>(read: (id: string) => Promise<T>) {
  return async (id: string) => {
    try {
      return await read(id)
    } catch (error) {
      if (error instanceof KeyloError && (error.status === 401 || error.status === 403)) {
        throw new ReceiptAccessError(error)
      }
      throw error
    }
  }
}

/** 回执属于登录主体。当前组织和权限由 receiptKey 单独检查。 */
export function receiptOwner(session?: Session) {
  if (!session) {
    return ''
  }
  return session.user.id
}

function platformStatusReceipt(
  session: Session,
  scope: BusinessWriteScope,
  resource: keyof typeof platformChangeResources,
) {
  const prefix = platformChangeResources[resource].permissionPrefix
  const permissions = [`${prefix}.read`, `${prefix}.write`]
  if (resource === 'certificate-profile-create' || resource === 'workload-identity-create') {
    permissions.push('platform.private_ca.trust_domains.read')
  }
  return scope.type === 'platform' &&
    permissions.every((permission) =>
      session.platform_permissions.some((held) => held === permission),
    )
    ? JSON.stringify([scope.type, resource])
    : undefined
}

export function receiptKey(
  session: Session | undefined,
  scope: BusinessWriteScope,
  resource: BusinessResource,
) {
  if (!session) {
    return undefined
  }
  if (scope.type === 'personal') {
    return (resource === 'profile' || resource === 'workspace') && scope.userId === session.user.id
      ? JSON.stringify([resource, scope.userId])
      : undefined
  }
  if (scope.type === 'inbox') {
    return resource === 'inbox' &&
      scope.userId === session.user.id &&
      scope.organizationId === session.active_organization_id
      ? JSON.stringify(['inbox', scope.userId, scope.organizationId ?? ''])
      : undefined
  }
  const prefix = scope.type === 'platform' ? 'platform' : 'organization'
  const permissions = scope.type === 'platform' ? session.platform_permissions : session.permissions
  if (isPlatformChangeResource(resource)) {
    return platformStatusReceipt(session, scope, resource)
  }
  if (scope.type === 'organization') {
    if (
      scope.organizationId !== session.active_organization_id ||
      !session.organizations.some((org) => org.id === scope.organizationId)
    ) {
      return undefined
    }
    const allowed = (() => {
      const has = (permission: Session['permissions'][number]) =>
        session.permissions.includes(permission)
      switch (resource) {
        case 'oidc-create-confidential':
        case 'oidc-create-public':
        case 'oidc-update':
        case 'oidc-rotate':
          return (
            has('organization.applications.read') &&
            has('organization.oidc_clients.read') &&
            has('organization.oidc_clients.write')
          )
        case 'departments':
          return has('organization.departments.read') && has('organization.departments.write')
        case 'roles':
          return has('organization.roles.read') && has('organization.roles.create')
        case 'role-edit':
          return (
            has('organization.roles.write') &&
            has('organization.roles.read') &&
            has('organization.members.read') &&
            has('organization.members.roles.read') &&
            has('organization.members.roles.write')
          )
        case 'files':
          return has('organization.files.read') && has('organization.files.write')
        case 'file-delete':
          return has('organization.files.read') && has('organization.files.delete')
        case 'dictionary-delete':
          return has('organization.dictionaries.read') && has('organization.dictionaries.delete')
        case 'jobs':
          return has('organization.dictionaries.export') || has('organization.dictionaries.import')
        case 'job-result-delete':
          return (
            has('organization.dictionaries.read') &&
            has('organization.dictionaries.export') &&
            has('organization.dictionary_job_results.delete')
          )
        case 'approvals':
          return has('organization.announcements.read')
        case 'approval-workflow':
          return has('organization.approvals.manage')
        default:
          return undefined
      }
    })()
    if (allowed !== undefined) {
      return allowed ? JSON.stringify([scope.type, scope.organizationId, resource]) : undefined
    }
  } else if (resource === 'dictionary-delete') {
    return session.platform_permissions.includes('platform.dictionaries.read') &&
      session.platform_permissions.includes('platform.dictionaries.delete')
      ? JSON.stringify([scope.type, '', resource])
      : undefined
  } else if (
    [
      'files',
      'file-delete',
      'jobs',
      'job-result-delete',
      'approvals',
      'approval-workflow',
    ].includes(resource)
  ) {
    return undefined
  }
  if (
    (scope.type === 'organization' &&
      (scope.organizationId !== session.active_organization_id ||
        !session.organizations.some((org) => org.id === scope.organizationId))) ||
    !permissions.some((permission) => permission === `${prefix}.${resource}.read`) ||
    !permissions.some(
      (permission) =>
        permission === `${prefix}.${resource}.write` ||
        (resource === 'announcements' && permission === `${prefix}.${resource}.publish`),
    )
  ) {
    return undefined
  }
  return JSON.stringify([
    scope.type,
    scope.type === 'organization' ? scope.organizationId : '',
    resource,
  ])
}

type ReceiptState = {
  receipts: Record<string, PendingReceipt>
  put: (key: string, receipt: PendingReceipt) => void
  remove: (key: string) => void
  clear: () => void
}

export const useBusinessReceipts = create<ReceiptState>((set) => ({
  receipts: {},
  put: (key, receipt) => set((state) => ({ receipts: { ...state.receipts, [key]: receipt } })),
  remove: (key) =>
    set((state) => {
      const receipts = { ...state.receipts }
      delete receipts[key]
      return { receipts }
    }),
  clear: () => set({ receipts: {} }),
}))

/** 恢复页面可能没有原表单回调。完成后清理回执并按需关闭编辑器。 */
export function finishBusinessReceipt(key: string, action?: () => void) {
  useBusinessReceipts.getState().remove(key)
  action?.()
}

// 登录失效时暂时隐藏回执。主动退出或换账号时清除，重新登录同一账号可继续查询。
let owner = receiptOwner(useKeylo.getState().session)
useKeylo.subscribe((next, previous) => {
  const nextOwner = receiptOwner(next.session)
  if ((!nextOwner && previous.transitioning) || (nextOwner && owner && nextOwner !== owner)) {
    useBusinessReceipts.getState().clear()
    owner = ''
  }
  if (nextOwner) {
    owner = nextOwner
  }
})
