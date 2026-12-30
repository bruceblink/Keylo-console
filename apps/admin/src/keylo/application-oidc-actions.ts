import type { ApplicationOidcClient, OidcCreate } from './application-oidc-contracts'
import type { useBusinessWrite } from './business-write'
import { keyloClient } from './client'

type Writer = ReturnType<typeof useBusinessWrite>
type Version = Awaited<ReturnType<typeof keyloClient.getApplicationOidc>>
type Actions = {
  organizationId: string
  applicationId: string
  current: Version | undefined
  stale: boolean
  busy: boolean
  confidential: Writer
  publicClient: Writer
  update: Writer
  rotation: Writer
  cacheResult: (result: { client: ApplicationOidcClient; etag: string }) => void
  success: () => void
  conflict: () => Promise<void>
  setSecret: (secret?: string) => void
  setLost: (lost: boolean) => void
}

/** 写入只使用当前版本。一次性密钥直接交给向导内存状态。 */
export function createOidcActions({
  organizationId,
  applicationId,
  current,
  stale,
  busy,
  confidential,
  publicClient,
  update,
  rotation,
  cacheResult,
  success,
  conflict,
  setSecret,
  setLost,
}: Actions) {
  function submit(input: OidcCreate & { active: boolean }) {
    if (!current || stale || busy) {
      return
    }
    const writer = current.client
      ? update
      : input.client_type === 'confidential'
        ? confidential
        : publicClient
    let delivered = false
    writer.submit(
      async (operation, proof) => {
        if (current.client) {
          const result = await keyloClient.updateApplicationOidc(
            organizationId,
            applicationId,
            {
              redirect_uris: input.redirect_uris,
              scopes: input.scopes,
              active: input.active,
            },
            current.etag,
            operation,
            proof,
          )
          cacheResult(result)
          return result
        }
        const result = await keyloClient.createApplicationOidc(
          organizationId,
          applicationId,
          {
            client_id: input.client_id,
            client_type: input.client_type,
            redirect_uris: input.redirect_uris,
            scopes: input.scopes,
          },
          current.etag,
          operation,
          proof,
        )
        setSecret(result.client_secret ?? undefined)
        delivered = Boolean(result.client_secret)
        cacheResult(result)
        return result
      },
      {
        onSuccess: () => {
          if (!current.client && input.client_type === 'confidential') {
            setLost(!delivered)
          }
          success()
        },
        onConflict: conflict,
        onVerification: () => {},
      },
    )
  }
  function rotateSecret() {
    if (!current?.client || stale || busy) {
      return
    }
    let delivered = false
    rotation.submit(
      async (operation, proof) => {
        const result = await keyloClient.rotateApplicationOidc(
          organizationId,
          applicationId,
          current.etag,
          operation,
          proof,
        )
        setSecret(result.client_secret ?? undefined)
        delivered = Boolean(result.client_secret)
        cacheResult(result)
        return result
      },
      {
        onSuccess: () => {
          setLost(!delivered)
          success()
        },
        onConflict: conflict,
        onVerification: () => {},
      },
    )
  }
  return { submit, rotateSecret }
}
