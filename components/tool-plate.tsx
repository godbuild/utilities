import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

function RegistrationMark({ position }: { position: string }) {
  return (
    <span aria-hidden="true" className={cn('pointer-events-none absolute text-foreground/45', position)}>
      <svg viewBox="0 0 10 10" className="size-2.5" fill="none" stroke="currentColor" strokeWidth="1">
        <path d="M5 0v10M0 5h10" />
      </svg>
    </span>
  )
}

interface ToolPlateProps {
  index: string
  title: string
  meta: string
  children: ReactNode
}

export function ToolPlate({ index, title, meta, children }: ToolPlateProps) {
  return (
    <section className="relative border border-foreground bg-card">
      <RegistrationMark position="-left-[5px] -top-[5px]" />
      <RegistrationMark position="-right-[5px] -top-[5px]" />
      <RegistrationMark position="-bottom-[5px] -left-[5px]" />
      <RegistrationMark position="-bottom-[5px] -right-[5px]" />

      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-b border-foreground px-4 py-3 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="flex size-5 items-center justify-center bg-accent font-mono text-[10px] font-semibold text-accent-foreground">
            {index}
          </span>
          <span className="font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-foreground">
            {title}
          </span>
        </div>
        <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">{meta}</span>
      </header>

      <div className="p-4 sm:p-6 md:p-8">{children}</div>
    </section>
  )
}
