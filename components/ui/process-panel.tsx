import { cn } from '@/lib/cn'
import { formatClock } from '@/lib/format'
import { CheckIcon } from './icons'

export interface ProcessStep {
  label: string
  state: 'done' | 'active' | 'pending'
}

interface ProcessPanelProps {
  title: string
  description?: string
  steps: ProcessStep[]
  elapsedSeconds: number
  note?: string
  className?: string
}

export function ProcessPanel({
  title,
  description,
  steps,
  elapsedSeconds,
  note,
  className,
}: ProcessPanelProps) {
  return (
    <div
      className={cn(
        'flex h-full min-h-[300px] flex-col justify-between border border-foreground/15 bg-background p-5 sm:p-6',
        className,
      )}
    >
      <div>
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            <span aria-hidden="true" className="size-2.5 animate-blink-square border border-foreground bg-accent" />
            Working
          </span>
          <span className="font-mono text-[11px] tabular-nums text-foreground">{formatClock(elapsedSeconds)}</span>
        </div>
        <p className="mt-5 text-lg font-bold tracking-[-0.015em] text-foreground" role="status" aria-live="polite">
          {title}
        </p>
        {description ? (
          <p className="mt-1.5 max-w-prose text-[13px] leading-relaxed text-muted-foreground text-pretty">
            {description}
          </p>
        ) : null}
      </div>

      <ol className="mt-6 flex flex-col">
        {steps.map((step, index) => (
          <li
            key={step.label}
            className={cn(
              'flex items-center justify-between gap-3 border-t border-foreground/10 py-2.5 font-mono text-[11px] uppercase tracking-[0.1em]',
              step.state === 'pending' ? 'text-muted-foreground/70' : 'text-foreground',
            )}
          >
            <span className="flex items-center gap-2.5">
              <span className="text-muted-foreground">{String(index + 1).padStart(2, '0')}</span>
              {step.label}
            </span>
            {step.state === 'done' ? (
              <CheckIcon className="size-3.5 text-status-strong" />
            ) : step.state === 'active' ? (
              <span
                aria-hidden="true"
                className="size-3 animate-spin-step border border-foreground border-t-accent"
              />
            ) : (
              <span aria-hidden="true" className="size-3 border border-foreground/20" />
            )}
          </li>
        ))}
      </ol>

      {note ? (
        <p className="mt-4 border-t border-foreground/10 pt-3 font-mono text-[10px] uppercase leading-relaxed tracking-[0.08em] text-muted-foreground">
          {note}
        </p>
      ) : null}
    </div>
  )
}
