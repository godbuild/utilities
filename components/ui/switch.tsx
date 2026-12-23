'use client'

import { cn } from '@/lib/cn'

interface SwitchProps {
  checked: boolean
  onChange: (checked: boolean) => void
  labelledBy?: string
  disabled?: boolean
}

export function Switch({ checked, onChange, labelledBy, disabled = false }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 items-center border border-foreground transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        checked ? 'bg-accent' : 'bg-background',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'block size-2.5 bg-foreground transition-transform duration-150',
          checked ? 'translate-x-[28px]' : 'translate-x-1',
        )}
      />
    </button>
  )
}
