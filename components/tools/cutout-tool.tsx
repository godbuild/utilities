'use client'

import { useEffect, useRef, useState } from 'react'
import {
  errorMessage,
  postJson,
  uploadFile,
  type CutoutResponse,
} from '@/lib/client'
import { cn } from '@/lib/cn'
import { fileExtension, formatBytes, formatClock } from '@/lib/format'
import type { UploadedFileInfo } from '@/lib/types'
import { useElapsed } from '@/hooks/use-elapsed'
import { Dropzone } from '@/components/ui/dropzone'
import { ArrowDownIcon, CutoutIcon, RefreshIcon } from '@/components/ui/icons'
import { EmptyStage, ErrorNote } from '@/components/ui/stage'
import { labelClass, primaryButton, secondaryButton } from '@/components/ui/styles'

const MAX_BYTES = 12 * 1024 * 1024
const ALLOWED_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp']

type Backdrop = 'transparent' | '#ffffff' | '#14171b' | '#ff5a1f'
type Phase = 'idle' | 'uploading' | 'processing' | 'done' | 'error'

const BACKDROPS: { id: Backdrop; label: string; swatch: string; stage: string }[] = [
  { id: 'transparent', label: 'Transparent', swatch: 'bg-checker', stage: 'bg-checker' },
  { id: '#ffffff', label: 'White', swatch: 'bg-paper', stage: 'bg-paper' },
  { id: '#14171b', label: 'Ink', swatch: 'bg-foreground', stage: 'bg-foreground' },
  { id: '#ff5a1f', label: 'Signal', swatch: 'bg-accent', stage: 'bg-accent' },
]

const CAPABILITIES = [
  'One general model — people, pets, products, vehicles, plants and furniture.',
  'No subject type to pick: the model finds the main subject on its own.',
  'Output is a PNG with a clean alpha edge, up to 2400 px on the long side.',
  'Swap the backdrop to white, ink or signal orange before downloading.',
]

export function CutoutTool() {
  const [phase, setPhase] = useState<Phase>('idle')
  const [error, setError] = useState('')
  const [sourceName, setSourceName] = useState('')
  const [sourcePreview, setSourcePreview] = useState<string | null>(null)
  const [uploaded, setUploaded] = useState<UploadedFileInfo | null>(null)
  const [result, setResult] = useState<CutoutResponse | null>(null)
  const [backdrop, setBackdrop] = useState<Backdrop>('transparent')

  const requestSeq = useRef(0)
  const previewUrlRef = useRef<string | null>(null)
  const lastFileRef = useRef<File | null>(null)

  const busy = phase === 'uploading' || phase === 'processing'
  const elapsed = useElapsed(busy)

  useEffect(() => {
    return () => {
      requestSeq.current += 1
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    }
  }, [])

  const reset = () => {
    requestSeq.current += 1
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = null
    }
    lastFileRef.current = null
    setPhase('idle')
    setError('')
    setSourceName('')
    setSourcePreview(null)
    setUploaded(null)
    setResult(null)
    setBackdrop('transparent')
  }

  const runCutout = async (fileId: string, nextBackdrop: Backdrop) => {
    const seq = ++requestSeq.current
    setPhase('processing')
    try {
      const response = await postJson<CutoutResponse>('/api/cutout', {
        fileId,
        background: nextBackdrop,
      })
      if (seq !== requestSeq.current) return
      setResult(response)
      setError('')
      setPhase('done')
    } catch (caught) {
      if (seq !== requestSeq.current) return
      setError(errorMessage(caught))
      setPhase('error')
    }
  }

  const handleFile = async (file: File) => {
    const extension = fileExtension(file.name)
    if (!ALLOWED_EXTENSIONS.includes(extension)) {
      setError('Use a PNG, JPG or WebP image.')
      setPhase('error')
      return
    }
    if (file.size === 0) {
      setError('That image is empty.')
      setPhase('error')
      return
    }
    if (file.size > MAX_BYTES) {
      setError('That image is larger than the 12 MB limit.')
      setPhase('error')
      return
    }

    requestSeq.current += 1
    const seq = requestSeq.current

    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    const previewUrl = URL.createObjectURL(file)
    previewUrlRef.current = previewUrl
    lastFileRef.current = file

    setSourceName(file.name)
    setSourcePreview(previewUrl)
    setUploaded(null)
    setResult(null)
    setError('')
    setPhase('uploading')

    try {
      const info = await uploadFile(file, 'image')
      if (seq !== requestSeq.current) return
      setUploaded(info)
      await runCutout(info.id, backdrop)
    } catch (caught) {
      if (seq !== requestSeq.current) return
      setError(errorMessage(caught))
      setPhase('error')
    }
  }

  const chooseBackdrop = (next: Backdrop) => {
    setBackdrop(next)
    if (!uploaded || busy) return
    setError('')
    void runCutout(uploaded.id, next)
  }

  const retry = () => {
    if (uploaded) {
      setError('')
      void runCutout(uploaded.id, backdrop)
    } else if (lastFileRef.current) {
      void handleFile(lastFileRef.current)
    }
  }

  const hasSource = Boolean(sourcePreview)
  const showDropzone = phase === 'idle' || (phase === 'error' && !hasSource)
  const activeBackdrop = BACKDROPS.find((item) => item.id === backdrop) ?? BACKDROPS[0]
  const stageStatusLabel =
    phase === 'done'
      ? 'Ready'
      : phase === 'error'
        ? 'Failed'
        : phase === 'uploading'
          ? 'Uploading'
          : phase === 'processing'
            ? 'Working'
            : 'Idle'

  return (
    <div className="flex flex-col gap-6">
      {showDropzone ? (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)] lg:gap-8">
          <Dropzone
            accept="image/png,image/jpeg,image/webp"
            title="Drop a photo to cut out"
            hint="People, pets, products, vehicles, plants and more. PNG, JPG or WebP up to 12 MB."
            formats={['PNG', 'JPG', 'WEBP']}
            icon={<CutoutIcon className="size-5" />}
            onFile={handleFile}
          />
          <div className="border border-foreground/15 bg-background p-4 sm:p-5">
            <p className={labelClass}>What it does</p>
            <p className="mt-2 text-[15px] font-semibold leading-snug tracking-[-0.01em] text-foreground">
              One general model, any subject.
            </p>
            <ul className="mt-3.5 flex flex-col gap-2.5">
              {CAPABILITIES.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-[13px] leading-relaxed text-muted-foreground">
                  <span aria-hidden="true" className="mt-[7px] size-1.5 shrink-0 bg-accent" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 border-t border-foreground/10 pt-3 font-mono text-[10px] uppercase leading-relaxed tracking-[0.08em] text-muted-foreground">
              First cutout after a cold start loads the model and takes longer. Later ones finish in a
              few seconds.
            </p>
          </div>
        </div>
      ) : null}

      {showDropzone && error ? <ErrorNote message={error} /> : null}

      {!showDropzone && hasSource ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-foreground/15 pb-3">
            <div className="min-w-0">
              <p className={labelClass}>Source</p>
              <p className="mt-0.5 truncate text-[14px] font-semibold tracking-[-0.01em] text-foreground">
                {sourceName}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span
                className={cn(
                  'flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em]',
                  phase === 'done'
                    ? 'text-status-strong'
                    : phase === 'error'
                      ? 'text-status-weak'
                      : 'text-muted-foreground',
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'size-1.5',
                    phase === 'done'
                      ? 'bg-status-strong'
                      : phase === 'error'
                        ? 'bg-status-weak'
                        : busy
                          ? 'animate-blink-square bg-accent'
                          : 'border border-foreground/30',
                  )}
                />
                {stageStatusLabel}
                {busy ? <span className="tabular-nums">· {formatClock(elapsed)}</span> : null}
              </span>
              <button type="button" onClick={reset} className={secondaryButton}>
                <RefreshIcon className="size-3.5" />
                New image
              </button>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2 md:gap-5">
            <figure className="flex min-w-0 flex-col gap-2">
              <figcaption className={labelClass}>Original</figcaption>
              <div className="flex h-[240px] items-center justify-center overflow-hidden border border-foreground/15 bg-background p-2 sm:h-[300px]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={sourcePreview ?? undefined}
                  alt={`Original upload: ${sourceName}`}
                  className="max-h-full max-w-full object-contain"
                />
              </div>
            </figure>

            <figure className="flex min-w-0 flex-col gap-2">
              <figcaption className="flex items-center justify-between gap-3">
                <span className={labelClass}>Cutout</span>
                {phase === 'done' && result ? (
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                    {result.width} × {result.height} px
                  </span>
                ) : null}
              </figcaption>

              <div
                className={cn(
                  'relative flex h-[240px] items-center justify-center overflow-hidden border border-foreground/15 p-2 sm:h-[300px]',
                  result ? activeBackdrop.stage : 'bg-background',
                )}
              >
                {phase === 'done' && result ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    key={result.file.id}
                    src={result.file.url}
                    alt={`Cutout of ${sourceName} on a ${activeBackdrop.label.toLowerCase()} backdrop`}
                    className="max-h-full max-w-full object-contain"
                  />
                ) : phase === 'error' ? (
                  <div className="flex flex-col items-center gap-3 px-4 text-center">
                    <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-status-weak">
                      Cutout failed
                    </span>
                    <button type="button" onClick={retry} className={secondaryButton}>
                      <RefreshIcon className="size-3.5" />
                      Try again
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-3 px-4 text-center">
                    <span className="font-mono text-[10px] uppercase leading-relaxed tracking-[0.16em] text-foreground">
                      {phase === 'uploading' ? 'Uploading image…' : 'Separating subject…'}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                      {formatClock(elapsed)}
                    </span>
                    <span className="max-w-[30ch] text-[12px] leading-relaxed text-muted-foreground">
                      First runs load the segmentation model; later cutouts take a few seconds.
                    </span>
                  </div>
                )}
                {busy ? (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-0.5 animate-scan bg-accent"
                  />
                ) : null}
              </div>
            </figure>
          </div>

          {phase === 'error' && error ? <ErrorNote message={error} /> : null}

          <div className="flex flex-col gap-5 border-t border-foreground/15 pt-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <span id="cutout-backdrop-label" className={labelClass}>
                Backdrop
              </span>
              <div
                role="group"
                aria-labelledby="cutout-backdrop-label"
                className="mt-2 flex flex-wrap gap-2"
              >
                {BACKDROPS.map((item) => {
                  const active = backdrop === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={active}
                      disabled={busy || !uploaded}
                      onClick={() => chooseBackdrop(item.id)}
                      className={cn(
                        'inline-flex items-center gap-2 border px-2.5 py-2 font-mono text-[10px] uppercase tracking-[0.1em] transition-colors disabled:pointer-events-none disabled:opacity-50',
                        active
                          ? 'border-foreground bg-foreground text-background'
                          : 'border-foreground/20 bg-background text-foreground hover:border-foreground',
                      )}
                    >
                      <span aria-hidden="true" className={cn('size-3.5 border border-foreground/30', item.swatch)} />
                      {item.label}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:items-end">
              {phase === 'done' && result ? (
                <>
                  <a
                    href={result.file.downloadUrl}
                    download
                    className={cn(primaryButton, 'w-full min-w-[220px] sm:w-auto')}
                  >
                    <span>Download PNG</span>
                    <ArrowDownIcon className="size-4" />
                  </a>
                  <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
                    {formatBytes(result.file.size)} · PNG · expires in 30 min
                  </p>
                </>
              ) : (
                <p className="font-mono text-[10px] uppercase leading-relaxed tracking-[0.08em] text-muted-foreground">
                  Download unlocks when the cutout is ready
                </p>
              )}
            </div>
          </div>
        </>
      ) : null}

      {!showDropzone && !hasSource ? (
        <EmptyStage
          label="Output / awaiting photo"
          hint="Choose an image to see the original and its cutout side by side."
          icon={<CutoutIcon className="size-5" />}
        />
      ) : null}
    </div>
  )
}
