import { useState, type FormEvent } from 'react'
import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { PixelBrandLogo } from '~/components/ui/pixel-icons'
import { Kbd, StatusBadge } from '~/components/ui/portfolio-primitives'
import { cn } from '~/lib/utils'

export type GateVariant = 'email' | 'passcode'

export interface AccessGateSubmission {
  variant: GateVariant
  email?: string
  name?: string
  passcode?: string
}

export interface AccessGateCardProps {
  /** Independent gate variant: email-only or name + passcode. */
  variant: GateVariant
  /** Document title displayed in the gate card. */
  title: string
  /** Optional subtitle/description override. */
  description?: string
  /** Optional error message from server verification (#4). */
  error?: string | null
  /** Optional loading state while verifying (#4). */
  submitting?: boolean
  /** Optional handler wired by #4 backend auth. */
  onSubmit?: (payload: AccessGateSubmission) => void | Promise<void>
  className?: string
}

/**
 * Portfolio Gate Card (`email` or `passcode` independent variants).
 * Uses shadcn `Input`, `Button`, and `Badge` primitives styled per Portfolio v21
 * so issue #4 can wire server verification directly via `onSubmit`.
 */
export function AccessGateCard({
  variant,
  title,
  description,
  error = null,
  submitting = false,
  onSubmit,
  className,
}: AccessGateCardProps) {
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [passcode, setPasscode] = useState('')
  const [previewNotice, setPreviewNotice] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!onSubmit) {
      setPreviewNotice(true)
      return
    }
    setPreviewNotice(false)
    if (variant === 'email') {
      await onSubmit({ variant, email: email.trim() })
    } else {
      await onSubmit({
        variant,
        name: name.trim(),
        passcode: passcode.trim(),
      })
    }
  }

  const defaultLead =
    variant === 'email'
      ? `Enter your email to request access to "${title}".`
      : `Enter your name and passcode to unlock "${title}".`

  return (
    <div
      data-slot="access-gate-card"
      data-variant={variant}
      className={cn(
        'w-full max-w-[360px] rounded-none border border-[var(--border)] bg-[var(--card)] p-[26px] shadow-[var(--sheet-shadow)]',
        className,
      )}
    >
      <div className="mb-3.5 flex items-center justify-between">
        <PixelBrandLogo size={20} className="text-[var(--primary)]" />
        <StatusBadge status={variant} showLock />
      </div>

      <h1 className="m-0 mb-2 font-serif text-[26px] font-normal leading-[1.12] tracking-[-0.02em] text-[var(--heading)]">
        {variant === 'email' ? 'Verify your email' : 'Enter passcode'}
      </h1>

      <p className="m-0 mb-[18px] font-sans text-[14px] leading-relaxed text-[var(--muted-foreground)]">
        {description || defaultLead}
      </p>

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
        {variant === 'email' ? (
          <label className="flex flex-col gap-1.5">
            <span className="font-[family-name:var(--font-ui)] text-[10px] uppercase tracking-[0.08em] text-[var(--faint)]">
              Email address
            </span>
            <Input
              type="email"
              required
              autoComplete="email"
              placeholder="name@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={submitting}
            />
          </label>
        ) : (
          <>
            <label className="flex flex-col gap-1.5">
              <span className="font-[family-name:var(--font-ui)] text-[10px] uppercase tracking-[0.08em] text-[var(--faint)]">
                Your name
              </span>
              <Input
                type="text"
                required
                autoComplete="name"
                placeholder="Alex Rivera"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={submitting}
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="font-[family-name:var(--font-ui)] text-[10px] uppercase tracking-[0.08em] text-[var(--faint)]">
                Passcode
              </span>
              <Input
                type="password"
                required
                autoComplete="one-time-code"
                placeholder="••••••"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                disabled={submitting}
                className="font-mono tracking-widest"
              />
            </label>
          </>
        )}

        {error ? (
          <p
            role="alert"
            className="rounded-none border border-[var(--destructive-border)] bg-[var(--destructive-bg)] px-3 py-2 text-xs text-[var(--destructive)]"
          >
            {error}
          </p>
        ) : null}

        {previewNotice ? (
          <p
            role="status"
            className="rounded-none border border-[var(--border)] bg-[var(--background)] px-3 py-2 font-[family-name:var(--font-ui)] text-[10px] leading-relaxed uppercase tracking-[0.04em] text-[var(--muted-foreground)]"
          >
            {variant === 'email' ? 'Email' : 'Passcode'} gate verification is
            not enabled on this document yet.
          </p>
        ) : null}

        <Button
          type="submit"
          variant="solid"
          size="lg"
          disabled={submitting}
          className="mt-1 w-full"
        >
          <span>
            {submitting
              ? 'Verifying…'
              : variant === 'email'
                ? 'Continue'
                : 'Unlock document'}
          </span>
          <Kbd variant="inverted">↵</Kbd>
        </Button>
      </form>
    </div>
  )
}
