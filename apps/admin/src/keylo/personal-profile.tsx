import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { formatDateTime } from '@/lib/format-date'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { useRef, useState } from 'react'

import { BusinessWriteNotice, useBusinessWrite } from './business-write'
import { keyloClient } from './client'
import { ErrorNotice, useFeedback, useRetrySeconds } from './feedback'
import { useOrgAccess } from './org-access'
import { PageLoading } from './page-loading'
import {
  useProfileEditor,
  type ProfileIntent,
  type ProfileVersion,
  type ProfileWriter,
} from './personal-profile-editor'
import { type PersonalProfile } from './profile-contracts'
import { refreshSession } from './session-actions'

function ProfileFacts({ profile }: { profile: PersonalProfile }) {
  const facts = [
    [m.keylo_profile_username(), profile.username],
    [m.keylo_profile_display_name(), profile.display_name ?? m.keylo_profile_default_name()],
    [
      m.keylo_profile_created(),
      formatDateTime(profile.created_at, Intl.DateTimeFormat().resolvedOptions().timeZone),
    ],
  ]
  return (
    <dl className="content-indent grid gap-3 text-sm">
      {facts.map(([label, value]) => (
        <div key={label} className="grid min-w-0 gap-1 sm:grid-cols-[9rem_1fr]">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="min-w-0 font-medium wrap-anywhere">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function ProfileSecurity({ profile }: { profile: PersonalProfile }) {
  const facts = [
    [
      m.keylo_profile_email(),
      profile.email_verified ? m.keylo_profile_verified() : m.keylo_profile_unverified(),
    ],
    [
      m.keylo_profile_totp(),
      profile.totp_enabled ? m.keylo_profile_enabled() : m.keylo_profile_disabled(),
    ],
    [
      m.keylo_profile_passkey(),
      profile.passkey_enabled ? m.keylo_profile_enabled() : m.keylo_profile_disabled(),
    ],
  ]
  return (
    <section className="bg-card text-card-foreground grid content-start gap-3 rounded-xl border p-4">
      <h2 className="text-base font-semibold tracking-tight">{m.keylo_profile_security()}</h2>
      <dl className="content-indent grid gap-3 text-sm">
        {facts.map(([label, value]) => (
          <div key={label} className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="bg-muted rounded-md px-2 py-1">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

type ProfileEditor = ReturnType<typeof useProfileEditor>

function ProfileEditorFields({
  intent,
  editor,
  writer,
}: {
  intent: ProfileIntent
  editor: ProfileEditor
  writer: ProfileWriter
}) {
  return (
    <>
      {intent === 'edit' ? (
        <div className="grid gap-1.5">
          <label htmlFor="profile-display-name" className="text-sm font-medium">
            {m.keylo_profile_display_name()}
          </label>
          <Input
            ref={editor.input}
            id="profile-display-name"
            name="display_name"
            autoComplete="nickname"
            value={editor.name}
            aria-invalid={editor.invalid}
            aria-describedby={editor.invalid ? 'profile-display-name-error' : undefined}
            disabled={writer.blocked || editor.stale || editor.reload.busy}
            onChange={(event) => editor.changeName(event.target.value)}
          />
          {editor.invalid && (
            <p id="profile-display-name-error" className="text-destructive text-sm">
              {m.keylo_profile_invalid_name()}
            </p>
          )}
        </div>
      ) : (
        <dl className="grid min-w-0 gap-1 text-sm">
          <dt className="text-muted-foreground">{m.keylo_profile_display_name()}</dt>
          <dd className="font-medium wrap-anywhere">
            {editor.version.data.display_name ?? m.keylo_profile_default_name()}
          </dd>
        </dl>
      )}
      {editor.stale && (
        <p role="alert" className="text-sm">
          {m.keylo_profile_stale()}
        </p>
      )}
      {editor.reloaded && (
        <p role="status" className="text-muted-foreground text-sm">
          {m.keylo_profile_reloaded()}
        </p>
      )}
      {editor.achieved && (
        <p role="status" className="text-muted-foreground text-sm">
          {m.keylo_profile_already_default()}
        </p>
      )}
      <ErrorNotice error={editor.readError} seconds={editor.reload.seconds} />
    </>
  )
}

function ProfileEditorActions({
  intent,
  editor,
  writer,
  onClose,
}: {
  intent: ProfileIntent
  editor: ProfileEditor
  writer: ProfileWriter
  onClose: () => void
}) {
  return (
    <DialogFooter>
      <Button type="button" variant="outline" disabled={writer.feedback.busy} onClick={onClose}>
        {m.keylo_cancel()}
      </Button>
      {editor.stale || editor.readError ? (
        <Button
          key="recheck"
          type="button"
          disabled={editor.reload.busy || Boolean(editor.reload.seconds) || writer.blocked}
          onClick={(event) => {
            event.preventDefault()
            editor.recheck()
          }}
        >
          {m.keylo_profile_recheck()}
        </Button>
      ) : (
        <Button
          key="save"
          type="submit"
          disabled={editor.achieved || writer.feedback.busy || writer.blocked || editor.reload.busy}
        >
          {intent === 'reset' ? m.keylo_profile_confirm_reset() : m.keylo_profile_save()}
        </Button>
      )}
    </DialogFooter>
  )
}

function ProfileDialog({
  initial,
  intent,
  userId,
  writer,
  onClose,
  onSaved,
}: {
  initial: ProfileVersion
  intent: ProfileIntent
  userId: string
  writer: ProfileWriter
  onClose: () => void
  onSaved: () => void
}) {
  const editor = useProfileEditor(initial, intent, userId, writer, onSaved)
  const title = intent === 'reset' ? m.keylo_profile_reset_title() : m.keylo_profile_edit()
  return (
    <Dialog
      open={!writer.verifying}
      onOpenChange={(open) => {
        if (!open && !writer.verifying && !writer.feedback.busy) {
          onClose()
        }
      }}
    >
      <DialogContent
        initialFocus={false}
        className="max-h-[calc(100dvh-2rem)] min-w-0 overflow-y-auto sm:max-w-lg"
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {intent === 'reset'
              ? m.keylo_profile_reset_description()
              : m.keylo_profile_edit_description()}
          </DialogDescription>
        </DialogHeader>
        <form
          method="post"
          aria-label={title}
          onSubmit={(event) => {
            event.preventDefault()
            editor.submit()
          }}
          className="content-indent grid min-w-0 gap-4"
        >
          <ProfileEditorFields intent={intent} editor={editor} writer={writer} />
          <BusinessWriteNotice writer={writer} />
          <ProfileEditorActions intent={intent} editor={editor} writer={writer} onClose={onClose} />
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** 个人资料只在账户页读取，查询和写入均绑定当前登录账号。 */
export function PersonalProfileCard({ userId, locked }: { userId: string; locked: boolean }) {
  const { handleError } = useOrgAccess()
  const feedback = useFeedback()
  const [intent, setIntent] = useState<ProfileIntent>()
  const trigger = useRef<HTMLButtonElement>(null)
  const query = useQuery({
    queryKey: ['keylo', 'profile', userId],
    queryFn: async ({ signal }) => {
      try {
        return await keyloClient.getMyProfile(userId, signal)
      } catch (error) {
        if (!signal.aborted) {
          await handleError(error)
        }
        throw error
      }
    },
    enabled: !locked,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    gcTime: 0,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  function updateSession() {
    void feedback.run(refreshSession)
  }
  const writer = useBusinessWrite({ type: 'personal', userId }, 'profile', updateSession)
  function close() {
    setIntent(undefined)
    requestAnimationFrame(() => trigger.current?.focus())
  }
  function saved() {
    close()
    updateSession()
  }
  function open(next: ProfileIntent, button: HTMLButtonElement) {
    trigger.current = button
    writer.clear()
    setIntent(next)
  }
  const current = !query.isError && !locked ? query.data : undefined
  return (
    <div className="grid min-w-0 gap-3 @3xl/content:grid-cols-2">
      <section className="bg-card text-card-foreground grid content-start gap-3 rounded-xl border p-4">
        <h2 className="text-base font-semibold tracking-tight">{m.keylo_profile_title()}</h2>
        {query.isPending && !locked && <PageLoading compact />}
        <ErrorNotice error={query.error} seconds={seconds} />
        <ErrorNotice error={feedback.error} seconds={feedback.seconds} />
        {query.isError && (
          <Button
            variant="outline"
            disabled={Boolean(seconds)}
            onClick={() => void query.refetch()}
          >
            {m.keylo_retry()}
          </Button>
        )}
        {current && (
          <>
            <ProfileFacts profile={current.data} />
            <div className="content-indent flex flex-wrap gap-2">
              <Button
                variant="outline"
                disabled={writer.blocked || writer.feedback.busy}
                onClick={(event) => open('edit', event.currentTarget)}
              >
                {m.keylo_profile_edit()}
              </Button>
              {current.data.display_name !== null && (
                <Button
                  variant="ghost"
                  disabled={writer.blocked || writer.feedback.busy}
                  onClick={(event) => open('reset', event.currentTarget)}
                >
                  {m.keylo_profile_reset()}
                </Button>
              )}
            </div>
          </>
        )}
        {!intent && <BusinessWriteNotice writer={writer} />}
      </section>
      {current && <ProfileSecurity profile={current.data} />}
      {intent && current && (
        <ProfileDialog
          key={intent}
          initial={current}
          intent={intent}
          userId={userId}
          writer={writer}
          onClose={close}
          onSaved={saved}
        />
      )}
    </div>
  )
}
