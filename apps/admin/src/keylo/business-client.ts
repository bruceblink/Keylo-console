import { type z } from 'zod'

import {
  checkParameterValue,
  inputValue,
  organizationPath,
  parameterPath,
  queryString,
  requireValue,
  segment,
  strongEtag,
  writeHeaders,
} from './business-client-support'
import {
  announcementPageSchema,
  announcementSchema,
  announcementStatusUpdateSchema,
  announcementWriteSchema,
  organizationParameterUpdateSchema,
  parameterPageSchema,
  parameterSchema,
  platformAuditPageSchema,
  platformParameterUpdateSchema,
  publishedAnnouncementPageSchema,
  workbenchSchema,
  type Announcement,
  type AnnouncementStatusUpdate,
  type AnnouncementWrite,
  type OrganizationParameterUpdate,
  type PlatformParameterUpdate,
} from './business-contracts'
import { type AuditParams } from './contracts'
import {
  dashboardMetricsSchema,
  dashboardRangeSchema,
  platformDashboardMetricsSchema,
  type DashboardRange,
} from './dashboard-contracts'
import { dashboardDictionaryJobHealthSchema } from './dashboard-dictionary-health-contracts'
import { dashboardHealthSchema, platformDashboardHealthSchema } from './dashboard-health-contracts'
import {
  dashboardInsightsSchema,
  platformDashboardInsightsSchema,
} from './dashboard-insights-contracts'
import {
  dashboardLoginStatisticsSchema,
  platformDashboardLoginStatisticsSchema,
} from './dashboard-login-contracts'
import { DictionaryClient } from './dictionary-client'
import { directoryQuery, type DirectoryAnnouncement, type DirectoryPage } from './directory-query'

/** 产品业务接口共享会话传输，资源路径和响应范围按各操作核验。 */
export abstract class BusinessClient extends DictionaryClient {
  private async read<T>(path: string, schema: z.ZodType<T>, signal?: AbortSignal) {
    return (await this.request(path, schema, 'GET', undefined, 45000, [200], { signal })).data
  }

  private async versioned<T>(path: string, schema: z.ZodType<T>, signal?: AbortSignal) {
    const { data, headers } = await this.request(path, schema, 'GET', undefined, 45000, [200], {
      signal,
    })
    return { data, etag: strongEtag(headers) }
  }

  async getOrganizationDashboardHealth(org: string, signal?: AbortSignal) {
    const path = `${organizationPath(org)}/dashboard/health`
    const data = await this.read(path, dashboardHealthSchema, signal)
    requireValue(data.organization_id === org)
    return data
  }

  async getPlatformDashboardHealth(signal?: AbortSignal) {
    return this.read('/platform/dashboard/health', platformDashboardHealthSchema, signal)
  }

  async getOrganizationDashboardInsights(org: string, range: DashboardRange, signal?: AbortSignal) {
    const selected = inputValue(dashboardRangeSchema, range)
    const data = await this.read(
      `${organizationPath(org)}/dashboard/insights?range=${selected}`,
      dashboardInsightsSchema,
      signal,
    )
    requireValue(data.organization_id === org && data.range === selected)
    return data
  }

  async getOrganizationDashboardLoginStatistics(
    org: string,
    range: DashboardRange,
    signal?: AbortSignal,
  ) {
    const selected = inputValue(dashboardRangeSchema, range)
    const data = await this.read(
      `${organizationPath(org)}/dashboard/login-statistics?range=${selected}`,
      dashboardLoginStatisticsSchema,
      signal,
    )
    requireValue(data.organization_id === org && data.range === selected)
    return data
  }

  async getPlatformDashboardLoginStatistics(range: DashboardRange, signal?: AbortSignal) {
    const selected = inputValue(dashboardRangeSchema, range)
    const data = await this.read(
      '/platform/dashboard/login-statistics?range=' + selected,
      platformDashboardLoginStatisticsSchema,
      signal,
    )
    requireValue(data.range === selected)
    return data
  }

  async getOrganizationDashboardDictionaryJobHealth(
    org: string,
    range: DashboardRange,
    signal?: AbortSignal,
  ) {
    const selected = inputValue(dashboardRangeSchema, range)
    const data = await this.read(
      `${organizationPath(org)}/dashboard/dictionary-job-health?range=${selected}`,
      dashboardDictionaryJobHealthSchema,
      signal,
    )
    requireValue(data.organization_id === org && data.range === selected)
    return data
  }

  async getPlatformDashboardInsights(range: DashboardRange, signal?: AbortSignal) {
    const selected = inputValue(dashboardRangeSchema, range)
    const data = await this.read(
      '/platform/dashboard/insights?range=' + selected,
      platformDashboardInsightsSchema,
      signal,
    )
    requireValue(data.range === selected)
    return data
  }

  async getOrganizationDashboardMetrics(org: string, range: DashboardRange, signal?: AbortSignal) {
    const selected = inputValue(dashboardRangeSchema, range)
    const data = await this.read(
      `${organizationPath(org)}/dashboard/metrics?range=${selected}`,
      dashboardMetricsSchema,
      signal,
    )
    requireValue(data.organization_id === org && data.range === selected)
    return data
  }

  async getPlatformDashboardMetrics(range: DashboardRange, signal?: AbortSignal) {
    const selected = inputValue(dashboardRangeSchema, range)
    const data = await this.read(
      '/platform/dashboard/metrics?range=' + selected,
      platformDashboardMetricsSchema,
      signal,
    )
    requireValue(data.range === selected)
    return data
  }

  private async write<T>(
    path: string,
    schema: z.ZodType<T>,
    method: 'POST' | 'PUT',
    body: unknown,
    operationId: string,
    proof?: string,
    etag?: string,
  ) {
    const { data, headers } = await this.request(
      path,
      schema,
      method,
      body,
      45000,
      [method === 'POST' ? 201 : 200],
      { headers: writeHeaders(operationId, proof, etag) },
    )
    return { data, etag: strongEtag(headers) }
  }

  async getWorkbench(signal?: AbortSignal) {
    const data = await this.read('/workbench', workbenchSchema, signal)
    requireValue(
      data.scope === 'platform' && data.announcements.every((item) => item.scope === 'platform'),
    )
    return data
  }

  async getOrganizationWorkbench(org: string, signal?: AbortSignal) {
    const data = await this.read(`${organizationPath(org)}/workbench`, workbenchSchema, signal)
    requireValue(data.scope === 'organization' && data.organization_id === org)
    return data
  }

  async listPlatformParameters(params: DirectoryPage, signal?: AbortSignal) {
    return this.read(
      `/platform/parameters${directoryQuery(params, 'page')}`,
      parameterPageSchema,
      signal,
    )
  }

  async listOrganizationParameters(org: string, params: DirectoryPage, signal?: AbortSignal) {
    return this.read(
      `${organizationPath(org)}/parameters${directoryQuery(params, 'page')}`,
      parameterPageSchema,
      signal,
    )
  }

  async getPlatformParameter(key: string, signal?: AbortSignal) {
    const result = await this.versioned(
      `/platform/parameters/${parameterPath(key)}`,
      parameterSchema,
      signal,
    )
    requireValue(result.data.key === key)
    return result
  }

  async getOrganizationParameter(org: string, key: string, signal?: AbortSignal) {
    const result = await this.versioned(
      `${organizationPath(org)}/parameters/${parameterPath(key)}`,
      parameterSchema,
      signal,
    )
    requireValue(result.data.key === key)
    return result
  }

  async replacePlatformParameter(
    key: string,
    input: PlatformParameterUpdate,
    etag: string,
    operationId: string,
    proof?: string,
  ) {
    const body = inputValue(platformParameterUpdateSchema, input)
    checkParameterValue(key, body.value)
    const result = await this.write(
      `/platform/parameters/${parameterPath(key)}`,
      parameterSchema,
      'PUT',
      body,
      operationId,
      proof,
      etag,
    )
    requireValue(result.data.key === key)
    return result
  }

  async replaceOrganizationParameter(
    org: string,
    key: string,
    input: OrganizationParameterUpdate,
    etag: string,
    operationId: string,
    proof?: string,
  ) {
    const body = inputValue(organizationParameterUpdateSchema, input)
    checkParameterValue(key, body.value)
    const result = await this.write(
      `${organizationPath(org)}/parameters/${parameterPath(key)}`,
      parameterSchema,
      'PUT',
      body,
      operationId,
      proof,
      etag,
    )
    requireValue(result.data.key === key)
    return result
  }

  async listPlatformAnnouncements(params: DirectoryAnnouncement, signal?: AbortSignal) {
    const data = await this.read(
      `/platform/announcements${directoryQuery(params, 'announcement')}`,
      announcementPageSchema,
      signal,
    )
    requireValue(data.items.every((item) => item.scope === 'platform'))
    return data
  }

  async listOrganizationAnnouncements(
    org: string,
    params: DirectoryAnnouncement,
    signal?: AbortSignal,
  ) {
    const data = await this.read(
      `${organizationPath(org)}/announcements${directoryQuery(params, 'announcement')}`,
      announcementPageSchema,
      signal,
    )
    requireValue(data.items.every((item) => item.scope === 'organization'))
    return data
  }

  async getPlatformAnnouncement(id: string, signal?: AbortSignal) {
    const result = await this.versioned(
      `/platform/announcements/${segment(id)}`,
      announcementSchema,
      signal,
    )
    requireValue(result.data.id === id && result.data.scope === 'platform')
    return result
  }

  async getOrganizationAnnouncement(org: string, id: string, signal?: AbortSignal) {
    const result = await this.versioned(
      `${organizationPath(org)}/announcements/${segment(id)}`,
      announcementSchema,
      signal,
    )
    requireValue(result.data.id === id && result.data.scope === 'organization')
    return result
  }

  async createPlatformAnnouncement(input: AnnouncementWrite, operationId: string, proof?: string) {
    const result = await this.write(
      '/platform/announcements',
      announcementSchema,
      'POST',
      inputValue(announcementWriteSchema, input),
      operationId,
      proof,
    )
    requireValue(result.data.scope === 'platform')
    return result
  }

  async createOrganizationAnnouncement(
    org: string,
    input: AnnouncementWrite,
    operationId: string,
    proof?: string,
  ) {
    const result = await this.write(
      `${organizationPath(org)}/announcements`,
      announcementSchema,
      'POST',
      inputValue(announcementWriteSchema, input),
      operationId,
      proof,
    )
    requireValue(result.data.scope === 'organization')
    return result
  }

  async replacePlatformAnnouncement(
    id: string,
    input: AnnouncementWrite,
    etag: string,
    operationId: string,
    proof?: string,
  ) {
    const result = await this.write(
      `/platform/announcements/${segment(id)}`,
      announcementSchema,
      'PUT',
      inputValue(announcementWriteSchema, input),
      operationId,
      proof,
      etag,
    )
    this.checkAnnouncement(result.data, id, 'platform')
    return result
  }

  async replaceOrganizationAnnouncement(
    org: string,
    id: string,
    input: AnnouncementWrite,
    etag: string,
    operationId: string,
    proof?: string,
  ) {
    const result = await this.write(
      `${organizationPath(org)}/announcements/${segment(id)}`,
      announcementSchema,
      'PUT',
      inputValue(announcementWriteSchema, input),
      operationId,
      proof,
      etag,
    )
    this.checkAnnouncement(result.data, id, 'organization')
    return result
  }

  async setPlatformAnnouncementStatus(
    id: string,
    input: AnnouncementStatusUpdate,
    etag: string,
    operationId: string,
    proof?: string,
  ) {
    const result = await this.write(
      `/platform/announcements/${segment(id)}/status`,
      announcementSchema,
      'PUT',
      inputValue(announcementStatusUpdateSchema, input),
      operationId,
      proof,
      etag,
    )
    this.checkAnnouncement(result.data, id, 'platform')
    requireValue(result.data.status === input.status)
    return result
  }

  async setOrganizationAnnouncementStatus(
    org: string,
    id: string,
    input: AnnouncementStatusUpdate,
    etag: string,
    operationId: string,
    proof?: string,
  ) {
    const result = await this.write(
      `${organizationPath(org)}/announcements/${segment(id)}/status`,
      announcementSchema,
      'PUT',
      inputValue(announcementStatusUpdateSchema, input),
      operationId,
      proof,
      etag,
    )
    this.checkAnnouncement(result.data, id, 'organization')
    requireValue(result.data.status === input.status)
    return result
  }

  private checkAnnouncement(data: Announcement, id: string, scope: Announcement['scope']) {
    requireValue(data.id === id && data.scope === scope)
  }

  async listPublishedAnnouncements(params: DirectoryPage, signal?: AbortSignal) {
    const data = await this.read(
      `/published-announcements${directoryQuery(params, 'page')}`,
      publishedAnnouncementPageSchema,
      signal,
    )
    requireValue(data.items.every((item) => item.scope === 'platform'))
    return data
  }

  async listPublishedOrganizationAnnouncements(
    org: string,
    params: DirectoryPage,
    signal?: AbortSignal,
  ) {
    return this.read(
      `${organizationPath(org)}/published-announcements${directoryQuery(params, 'page')}`,
      publishedAnnouncementPageSchema,
      signal,
    )
  }

  async listPlatformAuditEvents(params: AuditParams, signal?: AbortSignal) {
    return this.read(
      `/platform/audit-events${queryString(params)}`,
      platformAuditPageSchema,
      signal,
    )
  }
}
