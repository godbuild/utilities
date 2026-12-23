'use client'

import { useRef, useState, type DragEvent, type ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { UploadIcon } from './icons'

interface DropzoneProps {
  accept: string
  title: string
  hint: string
  formats: string[]
  icon?: ReactNode
  onFile: (file: File) => void
  disabled?: boolean
  compact?: boolean
}

export function Dropzone({
  accept,
  title,
  hint,
  formats,
  icon,
  onFile,
  disabled = false,
  compact = false,
}: DropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  const submitFiles = (files: FileList | null) => {
    const file = files?.[0]
    if (file) onFile(file)
  }

  const handleDragOver = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault()
    if (!disabled) setDragging(true)
  }

  const handleDragLeave = (event: DragEvent<HTMLButtonElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
  }

  const handleDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault()
    setDragging(false)
    if (!disabled) submitFiles(event.dataTransfer.files)
  }

  return (
    <div>
      <button
        type="button"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={cn(
          'group flex w-full flex-col items-center justify-center gap-3 border border-dashed px-5 text-center transition-colors',
          compact ? 'py-6' : 'py-9 sm:py-11',
          dragging
            ? 'border-accent bg-accent/10'
            : 'border-foreground/35 bg-background/60 hover:border-foreground hover:bg-background',
          disabled && 'pointer-events-none opacity-60',
        )}
      >
        <span
          className={cn(
            'flex items-center justify-center border border-foreground/25 bg-card text-foreground transition-colors group-hover:border-foreground',
            compact ? 'size-9' : 'size-12',
          )}
        >
          {icon ?? <UploadIcon className={compact ? 'size-4' : 'size-5'} />}
        </span>
        <span className="flex flex-col gap-1">
          <span className="text-[15px] font-semibold tracking-[-0.01em] text-foreground">{title}</span>
          <span className="text-[13px] leading-relaxed text-muted-foreground">{hint}</span>
        </span>
        {formats.length > 0 ? (
          <span className="flex flex-wrap items-center justify-center gap-1.5">
            {formats.map((format) => (
              <span
                key={format}
                className="border border-foreground/20 bg-card px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground"
              >
                {format}
              </span>
            ))}
          </span>
        ) : null}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          submitFiles(event.target.files)
          event.target.value = ''
        }}
      />
    </div>
  )
}
