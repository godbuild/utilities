'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  classifyPassword,
  generatePassword,
  PASSWORD_PRESETS,
  PASSWORD_WEIGHTS,
  type GeneratedPassword,
  type PasswordPreset,
} from '@/lib/password'
import { cn } from '@/lib/cn'
import { CheckIcon, CopyIcon, LockIcon, RefreshIcon } from '@/components/ui/icons'
import { StrengthMeter, strengthLabelClass } from '@/components/ui/strength-meter'
import { inputClass, labelClass, primaryButton, secondaryButton } from '@/components/ui/styles'

const CHECKLIST_ID = 'password-criteria'

export function PasswordTool() {
  const [preset, setPreset] = useState<PasswordPreset>('strong')
  const [generated, setGenerated] = useState<GeneratedPassword | null>(null)
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState(false)
  const [check, setCheck] = useState('')
  const copyTimer = useRef<number | null>(null)

  useEffect(() => {
    setGenerated(generatePassword(preset))
    setCopied(false)
    setCopyError(false)
  }, [preset])

  useEffect(() => {
    return () => {
      if (copyTimer.current) window.clearTimeout(copyTimer.current)
    }
  }, [])

  const generatedResult = useMemo(
    () => (generated ? classifyPassword(generated.password) : null),
    [generated],
  )
  const checkResult = useMemo(() => classifyPassword(check), [check])

  const handleRegenerate = () => {
    setGenerated(generatePassword(preset))
    setCopied(false)
    setCopyError(false)
  }

  const handleCopy = async () => {
    if (!generated) return
    setCopyError(false)

    let success = false
    try {
      await navigator.clipboard.writeText(generated.password)
      success = true
    } catch {
      try {
        const area = document.createElement('textarea')
        area.value = generated.password
        area.setAttribute('readonly', '')
        area.style.position = 'fixed'
        area.style.opacity = '0'
        document.body.appendChild(area)
        area.select()
        success = document.execCommand('copy')
        area.remove()
      } catch {
        success = false
      }
    }

    if (!success) {
      setCopyError(true)
      return
    }

    setCopied(true)
    if (copyTimer.current) window.clearTimeout(copyTimer.current)
    copyTimer.current = window.setTimeout(() => setCopied(false), 1800)
  }

  return (
    <div className="grid gap-6 min-[1180px]:grid-cols-2 min-[1180px]:gap-8">
      <section aria-labelledby="mint-heading" className="flex min-w-0 flex-col gap-5 border border-foreground/15 bg-background p-4 sm:p-6">
        <div className="flex items-center justify-between gap-3 border-b border-foreground/10 pb-3">
          <h3 id="mint-heading" className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-foreground">
            A / Mint
          </h3>
          <span className={labelClass}>Crypto RNG</span>
        </div>

        <div className="flex flex-col gap-2.5">
          <span id="preset-label" className={labelClass}>
            Strength preset
          </span>
          <div role="group" aria-labelledby="preset-label" className="grid grid-cols-3 gap-2">
            {PASSWORD_WEIGHTS.map((weight) => {
              const config = PASSWORD_PRESETS[weight]
              const active = preset === weight
              return (
                <button
                  key={weight}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPreset(weight)}
                  className={cn(
                    'flex flex-col items-start gap-1 border px-2.5 py-2.5 text-left transition-colors',
                    active
                      ? 'border-foreground bg-foreground text-background'
                      : 'border-foreground/20 bg-card text-foreground hover:border-foreground',
                  )}
                >
                  <span className="text-[14px] font-bold leading-none tracking-[-0.01em]">{config.title}</span>
                  <span
                    className={cn(
                      'font-mono text-[9px] uppercase leading-tight tracking-[0.04em] sm:text-[9.5px]',
                      active ? 'text-background/70' : 'text-muted-foreground',
                    )}
                  >
                    {config.summary}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        <div>
          <span className={labelClass}>Generated password</span>
          <div className="mt-2 border border-foreground/20 bg-card px-4 py-4">
            <p
              aria-live="polite"
              className="select-all break-all font-mono text-[19px] font-medium leading-relaxed tracking-[0.01em] text-foreground sm:text-[21px]"
            >
              {generated ? generated.password : '············'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={handleRegenerate} className={secondaryButton}>
            <RefreshIcon className="size-3.5" />
            New password
          </button>
          <button type="button" onClick={handleCopy} className={cn(primaryButton, 'justify-center')}>
            {copied ? <CheckIcon className="size-4" /> : <CopyIcon className="size-4" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>

        {copyError ? (
          <p role="alert" className="text-[12.5px] leading-relaxed text-status-weak">
            Copying was blocked by your browser. Select the password and copy it manually.
          </p>
        ) : null}

        <div>
          <div className="flex items-baseline justify-between gap-3">
            <span
              className={cn(
                'font-mono text-[11px] font-semibold uppercase tracking-[0.16em]',
                strengthLabelClass(generatedResult?.level ?? null),
              )}
            >
              {generatedResult?.level ?? '—'}
            </span>
            <span className="font-mono text-[11px] text-muted-foreground">
              ≈ {generatedResult?.bits ?? 0} bits
            </span>
          </div>
          <StrengthMeter level={generatedResult?.level ?? null} className="mt-2" />
          <p className="mt-2 text-[12.5px] leading-relaxed text-muted-foreground">
            Offline crack time:{' '}
            <span className="font-medium text-foreground">{generatedResult?.crackTime ?? '—'}</span> at 1
            trillion guesses/sec.
          </p>
        </div>

        <p className="flex items-start gap-2 border-t border-foreground/10 pt-4 text-[12.5px] leading-relaxed text-muted-foreground">
          <LockIcon className="mt-0.5 size-3.5 shrink-0" />
          Generated in this browser with crypto.getRandomValues(). Nothing is sent to the server or stored.
        </p>
      </section>

      <section aria-labelledby="grade-heading" className="flex min-w-0 flex-col gap-5 border border-foreground/15 bg-background p-4 sm:p-6">
        <div className="flex items-center justify-between gap-3 border-b border-foreground/10 pb-3">
          <h3 id="grade-heading" className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-foreground">
            B / Grade
          </h3>
          <span className={labelClass}>Stays on this device</span>
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="password-check" className={labelClass}>
            Test a password
          </label>
          <input
            id="password-check"
            type="text"
            value={check}
            onChange={(event) => setCheck(event.target.value.slice(0, 200))}
            placeholder="Type or paste a password…"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            maxLength={200}
            aria-describedby="password-check-help"
            className={cn(inputClass, 'font-mono text-[15px]')}
          />
          <p id="password-check-help" className="text-[12.5px] leading-relaxed text-muted-foreground">
            Graded locally, character by character. The input is never transmitted.
          </p>
        </div>

        <div className="border border-foreground/15 bg-card p-4">
          <div className="flex items-baseline justify-between gap-3">
            <span
              className={cn(
                'font-mono text-[12px] font-semibold uppercase tracking-[0.16em]',
                check ? strengthLabelClass(checkResult.level) : 'text-muted-foreground',
              )}
            >
              {check ? (checkResult.level ?? '—') : 'Awaiting input'}
            </span>
            <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
              {check ? `≈ ${checkResult.bits} bits` : '— bits'}
            </span>
          </div>
          <StrengthMeter level={check ? checkResult.level : null} className="mt-2.5" />
          <p className="mt-2.5 text-[12.5px] leading-relaxed text-muted-foreground">
            {check ? (
              <>
                Offline crack time:{' '}
                <span className="font-medium text-foreground">{checkResult.crackTime}</span> at 1 trillion
                guesses/sec.
              </>
            ) : (
              'Start typing to see the strength reading and the checklist below.'
            )}
          </p>
          {check && checkResult.note ? (
            <p className="mt-2.5 border-t border-foreground/10 pt-2.5 text-[12.5px] leading-relaxed text-status-medium">
              {checkResult.note}
            </p>
          ) : null}
        </div>

        <div>
          <span className={labelClass}>Checklist</span>
          <ul id={CHECKLIST_ID} aria-label="Password criteria" className="mt-2.5 grid gap-x-5 gap-y-2.5 sm:grid-cols-2">
            {checkResult.checks.map((item) => {
              const passed = check.length > 0 && item.pass
              return (
                <li key={item.id} className="flex items-start gap-2.5 text-[13px] leading-snug">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'mt-px flex size-4 shrink-0 items-center justify-center border',
                      !check
                        ? 'border-foreground/20 text-muted-foreground'
                        : item.pass
                          ? 'border-status-strong bg-status-strong text-card'
                          : 'border-foreground/25 text-muted-foreground',
                    )}
                  >
                    {passed ? (
                      <CheckIcon className="size-2.5" strokeWidth={2.4} />
                    ) : (
                      <span className="h-px w-1.5 bg-current" />
                    )}
                  </span>
                  <span className={cn(check && item.pass ? 'text-foreground' : 'text-muted-foreground')}>
                    {item.label}
                  </span>
                  <span className="sr-only">{check ? (item.pass ? 'met' : 'not met') : 'not yet graded'}</span>
                </li>
              )
            })}
          </ul>
        </div>

        <p className="flex items-start gap-2 border-t border-foreground/10 pt-4 text-[12.5px] leading-relaxed text-muted-foreground">
          <LockIcon className="mt-0.5 size-3.5 shrink-0" />
          A score below 40 bits grades weak, 40 to 79 medium, and 80 or more strong. Common words,
          repeats and sequences lose points.
        </p>
      </section>
    </div>
  )
}
