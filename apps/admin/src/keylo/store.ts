import { QueryClient } from '@tanstack/react-query'
import { create } from 'zustand'

import { KeyloError, keyloClient } from './client'
import { type Bootstrap, type Session } from './contracts'
import type { SessionLifetime } from './session-security-contracts'

export const keyloQueries = new QueryClient({ defaultOptions: { queries: { retry: false } } })

interface KeyloState {
  phase: 'idle' | 'loading' | 'ready' | 'error'
  bootstrap?: Bootstrap
  session?: Session
  sessionObservedAt?: number
  sessionLocked: boolean
  error?: unknown
  logoutUncertain: boolean
  organizationUncertain: boolean
  transitioning: boolean
  scopeVersion: number
  deniedPaths: string[]
  initialize: () => Promise<void>
  reload: () => Promise<void>
  setBootstrap: (bootstrap: Bootstrap) => void
  resetAnonymous: () => Promise<void>
  setSession: (session?: Session) => void
  updateLifetime: (id: string, lifetime: SessionLifetime) => void
  lockSession: (locked: boolean) => void
  setLogoutUncertain: (uncertain: boolean) => void
  setOrganizationUncertain: (uncertain: boolean) => void
  beginTransition: () => void
  endTransition: () => void
  denyPath: (path: string) => void
  clearDenied: () => void
}

function clearQueries() {
  void keyloQueries.cancelQueries()
  keyloQueries.clear()
}

function sameScope(previous: Session | undefined, next: Session | undefined) {
  if (!previous || !next) {
    return previous === next
  }
  return (
    previous.user.id === next.user.id &&
    previous.session_id === next.session_id &&
    previous.active_organization_id === next.active_organization_id &&
    previous.csrf_token === next.csrf_token &&
    previous.organizations.some((org) => org.id === previous.active_organization_id) ===
      next.organizations.some((org) => org.id === next.active_organization_id) &&
    JSON.stringify([...previous.permissions].sort()) ===
      JSON.stringify([...next.permissions].sort()) &&
    JSON.stringify([...previous.platform_permissions].sort()) ===
      JSON.stringify([...next.platform_permissions].sort())
  )
}

function olderLifetime(previous: SessionLifetime, next: SessionLifetime) {
  return (
    next.server_time < previous.server_time ||
    (next.server_time === previous.server_time && next.idle_expires_at <= previous.idle_expires_at)
  )
}

export const useKeylo = create<KeyloState>((set, get) => ({
  phase: 'idle',
  logoutUncertain: false,
  organizationUncertain: false,
  transitioning: false,
  sessionLocked: false,
  scopeVersion: 0,
  deniedPaths: [],
  initialize: async () => {
    if (get().phase === 'idle') {
      await get().reload()
    }
  },
  reload: async () => {
    set({ phase: 'loading', error: undefined })
    try {
      const bootstrap = await keyloClient.bootstrap()
      let session: Session | undefined
      if (bootstrap.installation === 'ready') {
        try {
          session = await keyloClient.session()
        } catch (error) {
          if (!(error instanceof KeyloError) || error.status !== 401) {
            throw error
          }
        }
      }
      clearQueries()
      set({
        phase: 'ready',
        bootstrap,
        session,
        sessionObservedAt: session?.lifetime ? Date.now() : undefined,
        sessionLocked: false,
        error: undefined,
        logoutUncertain: false,
        organizationUncertain: false,
        transitioning: false,
        deniedPaths: [],
        scopeVersion: get().scopeVersion + 1,
      })
    } catch (error) {
      clearQueries()
      set({ phase: 'error', session: undefined, error, scopeVersion: get().scopeVersion + 1 })
    }
  },
  setBootstrap: (bootstrap) => set({ bootstrap, phase: 'ready', error: undefined }),
  resetAnonymous: async () => {
    clearQueries()
    keyloClient.clear()
    set({
      phase: 'loading',
      session: undefined,
      sessionObservedAt: undefined,
      sessionLocked: false,
      scopeVersion: get().scopeVersion + 1,
      deniedPaths: [],
      logoutUncertain: false,
      organizationUncertain: false,
    })
    try {
      const bootstrap = await keyloClient.bootstrap()
      set({ phase: 'ready', bootstrap, error: undefined })
    } catch (error) {
      set({ phase: 'error', error })
    }
  },
  setSession: (session) => {
    const previous = get().session
    const changed = !sameScope(previous, session)
    const keepLifetime = Boolean(
      previous?.session_id &&
      previous.session_id === session?.session_id &&
      previous.lifetime &&
      session.lifetime &&
      olderLifetime(previous.lifetime, session.lifetime),
    )
    if (keepLifetime && previous?.lifetime && session) {
      session = { ...session, lifetime: previous.lifetime }
    }
    if (changed) {
      clearQueries()
    }
    set({
      session,
      sessionObservedAt: keepLifetime
        ? get().sessionObservedAt
        : session?.lifetime
          ? Date.now()
          : undefined,
      ...(changed && { scopeVersion: get().scopeVersion + 1, deniedPaths: [] }),
      ...(!session && { logoutUncertain: false, organizationUncertain: false }),
    })
  },
  updateLifetime: (id, lifetime) => {
    const session = get().session
    if (
      !session ||
      session.session_id !== id ||
      (session.lifetime && olderLifetime(session.lifetime, lifetime))
    ) {
      return
    }
    set({ session: { ...session, lifetime }, sessionObservedAt: Date.now() })
  },
  lockSession: (sessionLocked) => {
    if (get().sessionLocked === sessionLocked) {
      return
    }
    if (sessionLocked) {
      clearQueries()
      keyloClient.clear()
    }
    set({
      sessionLocked,
      ...(sessionLocked && {
        session: undefined,
        sessionObservedAt: undefined,
        deniedPaths: [],
        scopeVersion: get().scopeVersion + 1,
      }),
    })
  },
  setLogoutUncertain: (logoutUncertain) => set({ logoutUncertain }),
  setOrganizationUncertain: (organizationUncertain) => set({ organizationUncertain }),
  beginTransition: () => {
    clearQueries()
    set({ transitioning: true, scopeVersion: get().scopeVersion + 1 })
  },
  endTransition: () => set({ transitioning: false }),
  denyPath: (path) => {
    if (get().deniedPaths.includes(path)) {
      return
    }
    clearQueries()
    set({ deniedPaths: [...get().deniedPaths, path], scopeVersion: get().scopeVersion + 1 })
  },
  clearDenied: () => set({ deniedPaths: [] }),
}))
