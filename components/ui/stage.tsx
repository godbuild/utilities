import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { labelClass } from './styles'

interface EmptyStageProps {
  label: string
  hint: string
  icon: ReactNode
  className?: string
}

export function EmptyStage({ label, hint, icon, className }: EmptyStageProps) {
  return (
    <div
      className={cn(
        'flex min-h-[300px] h-full flex-col items-center justify-center gap-3 border border-foreground/15 bg-background p-6 text-center',
        className,
      )}
    >
      <span className="flex size-10 items-center justify-center border border-foreground/20 text-muted-foreground">
        {icon}
      </span>
      <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-foreground">{label}</span>
      <span className="max-w-[30ch] text-[13px] leading-relaxed text-muted-foreground text-pretty">{hint}</span>
    </div>
  )
}

interface ErrorNoteProps {
  message: string
  className?: string
}

export function ErrorNote({ message, className }: ErrorNoteProps) {
  return (
    <p
      role="alert"
      className={cn(
        'flex items-start gap-2.5 border border-status-weak/40 bg-status-weak/10 px-3.5 py-3 text-[13px] leading-relaxed text-status-weak',
        className,
      )}
    >
      <span aria-hidden="true" className="mt-[7px] size-1.5 shrink-0 bg-status-weak" />
      <span>{message}</span>
    </p>
  )
}

interface ReadoutProps {
  label: string
  value: ReactNode
  className?: string
}

export function Readout({ label, value, className }: ReadoutProps) {
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <span className={labelClass}>{label}</span>
      <span className="text-[13px] font-medium leading-snug text-foreground">{value}</span>
    </div>
  )
}

interface MetaStatProps {
  label: string
  value: ReactNode
}

export function MetaStat({ label, value }: MetaStatProps) {
  return (
    <div className="flex flex-col gap-1">
      <dt className={labelClass}>{label}</dt>
      <dd className="font-mono text-[12px] font-medium text-foreground">{value}</dd>
    </div>
  )
}
