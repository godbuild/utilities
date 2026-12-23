import { cn } from '@/lib/cn'
import type { StrengthLevel } from '@/lib/types'

const SEGMENTS: StrengthLevel[] = ['weak', 'medium', 'strong']

const LEVEL_FILL: Record<StrengthLevel, string> = {
  weak: 'border-status-weak bg-status-weak',
  medium: 'border-status-medium bg-status-medium',
  strong: 'border-status-strong bg-status-strong',
}

export function strengthLabelClass(level: StrengthLevel | null): string {
  if (level === 'weak') return 'text-status-weak'
  if (level === 'medium') return 'text-status-medium'
  if (level === 'strong') return 'text-status-strong'
  return 'text-muted-foreground'
}

interface StrengthMeterProps {
  level: StrengthLevel | null
  className?: string
}

export function StrengthMeter({ level, className }: StrengthMeterProps) {
  const activeCount = level ? SEGMENTS.indexOf(level) + 1 : 0
  const fillClass = level ? LEVEL_FILL[level] : ''

  return (
    <div
      className={cn('flex gap-1', className)}
      role="meter"
      aria-label="Password strength"
      aria-valuemin={0}
      aria-valuemax={3}
      aria-valuenow={activeCount}
      aria-valuetext={level ? `${level}, ${activeCount} of 3 segments` : 'not graded'}
    >
      {SEGMENTS.map((segment, index) => (
        <span
          key={segment}
          className={cn(
            'h-2.5 flex-1 border transition-colors duration-300',
            index < activeCount ? fillClass : 'border-foreground/15 bg-muted/70',
          )}
        />
      ))}
    </div>
  )
}
