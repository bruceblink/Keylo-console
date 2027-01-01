import { z } from 'zod'

import { consoleRoutes } from './console-routes'

export const homeTab = '/setup/admin'
export const workspaceTabLimit = 24

export const workspaceTabPaths: ReadonlySet<string> = new Set([
  ...Object.keys(consoleRoutes),
  '/setup/account',
  '/inbox',
  '/inbox/announcements',
])
const tabSchema = z.strictObject({
  path: z.string().refine((path) => workspaceTabPaths.has(path)),
  pinned: z.boolean(),
})

export const workspaceTabsSchema = z
  .strictObject({ tabs: z.array(tabSchema).max(workspaceTabLimit) })
  .refine(({ tabs }) => new Set(tabs.map((tab) => tab.path)).size === tabs.length)

export type WorkspaceTabs = z.infer<typeof workspaceTabsSchema>
export type WorkspaceTab = WorkspaceTabs['tabs'][number]
export type WorkspaceTabsVersion = { data: WorkspaceTabs; etag: string }
