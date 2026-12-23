'use client'

import { useEffect, useRef, useState } from 'react'
import {
  errorMessage,
  postJson,
  uploadFile,
  type GifResponse,
} from '@/lib/client'
import { cn } from '@/lib/cn'
import { fileExtension, formatBytes, formatClock, formatDurationPrecise } from '@/lib/format'
import { useElapsed } from '@/hooks/use-elapsed'
import { Dropzone } from '@/components/ui/dropzone'
import { ArrowDownIcon, CheckIcon, FilmIcon, RefreshIcon } from '@/components/ui/icons'
import { ProcessPanel, type ProcessStep } from '@/components/ui/process-panel'
import { EmptyStage, ErrorNote, MetaStat } from '@/components/ui/stage'
import { labelClass, primaryButton, secondaryButton } from '@/components/ui/styles'

const MAX_BYTES = 50 * 1024 * 1024
const MIN_SECONDS = 3
const MAX_SECONDS = 20
const ALLOWED_EXTENSIONS = ['mp4', 'webm', 'mov', 'm4v']
const FPS_OPTIONS = [10, 15, 20] as const
const WIDTH_OPTIONS = [320, 480, 640] as const

type Phase = 'idle' | 'reading' | 'ready' | 'uploading' | 'encoding' | 'done' | 'error'

interface ClipMeta {
  duration: number | null
  width: number | null
  height: number | null
  previewUrl: string | null
}

function readVideoMetadata(file: File): Promise<{ duration: number | null; width: number | null; height: number | null; url: string }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const video = document.createElement('video')
    video.preload = 'metadata'
    video.muted = true
    video.playsInline = true

    let timer = 0
    const cleanup = () => {
      window.clearTimeout(timer)
      video.removeAttribute('src')
      video.load()
    }

    timer = window.setTimeout(() => {
      cleanup()
      reject(new Error('Timed out while reading the clip.'))
    }, 12000)

    video.onloadedmetadata = () => {
      const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : null
      const width = video.videoWidth > 0 ? video.videoWidth : null
      const height = video.videoHeight > 0 ? video.videoHeight : null
      cleanup()
      resolve({ duration, width, height, url })
    }

    video.onerror = () => {
      cleanup()
      reject(new Error('This browser cannot preview the clip.'))
    }

    video.src = url
  })
}

export function GifTool() {
  const [phase, setPhase] = useState<Phase>('idle')
  const [file, setFile] = useState<File | null>(null)
  const [meta, setMeta] = useState<ClipMeta | null>(null)
  const [fps, setFps] = useState<number>(10)
  const [width, setWidth] = useState<number>(480)
  const [result, setResult] = useState<GifResponse | null>(null)
  const [error, setError] = useState('')

  const previewUrlRef = useRef<string | null>(null)
  const requestSeq = useRef(0)

  const busy = phase === 'uploading' || phase === 'encoding'
  const working = phase === 'reading' || busy
  const elapsed = useElapsed(working)

  useEffect(() => {
    return () => {
      requestSeq.current += 1
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    }
  }, [])

  const clearPreview = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = null
    }
  }

  const reset = () => {
    requestSeq.current += 1
    clearPreview()
    setPhase('idle')
    setFile(null)
    setMeta(null)
    setResult(null)
    setError('')
    setFps(10)
    setWidth(480)
  }

  const handleFile = async (picked: File) => {
    const extension = fileExtension(picked.name)
    if (!ALLOWED_EXTENSIONS.includes(extension)) {
      setError('Use an MP4, WebM or MOV clip.')
      setPhase('error')
      return
    }
    if (picked.size === 0) {
      setError('That clip is empty.')
      setPhase('error')
      return
    }
    if (picked.size > MAX_BYTES) {
      setError('That clip is larger than the 50 MB limit.')
      setPhase('error')
      return
    }

    const seq = ++requestSeq.current
    clearPreview()
    setError('')
    setResult(null)
    setFile(picked)
    setMeta(null)
    setPhase('reading')

    try {
      const info = await readVideoMetadata(picked)
      if (seq !== requestSeq.current) {
        URL.revokeObjectURL(info.url)
        return
      }

      if (info.duration !== null && info.duration < MIN_SECONDS) {
        URL.revokeObjectURL(info.url)
        setFile(null)
        setError(`Too short — clips must be at least ${MIN_SECONDS} seconds. This one is ${info.duration.toFixed(1)}s.`)
        setPhase('error')
        return
      }
      if (info.duration !== null && info.duration > MAX_SECONDS) {
        URL.revokeObjectURL(info.url)
        setFile(null)
        setError(`Too long — keep clips to ${MAX_SECONDS} seconds or less. This one is ${info.duration.toFixed(1)}s.`)
        setPhase('error')
        return
      }

      previewUrlRef.current = info.url
      setMeta({ duration: info.duration, width: info.width, height: info.height, previewUrl: info.url })
      setPhase('ready')
    } catch {
      if (seq !== requestSeq.current) return
      setMeta({ duration: null, width: null, height: null, previewUrl: null })
      setPhase('ready')
    }
  }

  const handleConvert = async () => {
    if (!file || busy) return
    setError('')
    setResult(null)
    setPhase('uploading')

    const seq = ++requestSeq.current
    try {
      const uploaded = await uploadFile(file, 'video')
      if (seq !== requestSeq.current) return
      setPhase('encoding')
      const response = await postJson<GifResponse>('/api/gif', {
        fileId: uploaded.id,
        fps,
        width,
      })
      if (seq !== requestSeq.current) return
      setResult(response)
      setPhase('done')
    } catch (caught) {
      if (seq !== requestSeq.current) return
      setError(errorMessage(caught))
      setPhase('error')
    }
  }

  let steps: ProcessStep[]
  let processTitle: string
  let processDescription: string

  if (phase === 'reading') {
    processTitle = 'Checking the clip'
    processDescription = 'Reading the duration and frame size in your browser.'
    steps = [
      { label: 'Read clip', state: 'active' },
      { label: 'Upload to temp vault', state: 'pending' },
      { label: 'Encode GIF', state: 'pending' },
      { label: 'Store result', state: 'pending' },
    ]
  } else if (phase === 'uploading') {
    processTitle = 'Uploading to the temp vault'
    processDescription = 'Sending the clip to the server for encoding.'
    steps = [
      { label: 'Read clip', state: 'done' },
      { label: 'Upload to temp vault', state: 'active' },
      { label: 'Encode GIF', state: 'pending' },
      { label: 'Store result', state: 'pending' },
    ]
  } else {
    processTitle = 'Encoding your GIF'
    processDescription = 'Building a 256-colour palette and dithering every frame.'
    steps = [
      { label: 'Read clip', state: 'done' },
      { label: 'Upload to temp vault', state: 'done' },
      { label: 'Encode GIF', state: 'active' },
      { label: 'Store result', state: 'pending' },
    ]
  }

  const durationLabel = meta?.duration ? formatClock(meta.duration) : '—'
  const resolutionLabel =
    meta?.width && meta?.height ? `${meta.width} × ${meta.height}` : '—'
  const lengthOk = meta?.duration != null && meta.duration >= MIN_SECONDS && meta.duration <= MAX_SECONDS

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:gap-8">
      <div className="flex min-w-0 flex-col gap-5">
        {!file ? (
          <Dropzone
            accept="video/mp4,video/webm,video/quicktime,video/x-m4v,.mp4,.webm,.mov,.m4v"
            title="Drop a video clip"
            hint="MP4, WebM or MOV. Clips must run 3 to 20 seconds and stay under 50 MB."
            formats={['MP4', 'WEBM', 'MOV', '3–20 s', '50 MB']}
            icon={<FilmIcon className="size-5" />}
            onFile={handleFile}
            disabled={working}
          />
        ) : (
          <div className="border border-foreground/15 bg-background p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className={labelClass}>Source clip</p>
                <p className="mt-1 truncate text-[15px] font-bold tracking-[-0.01em] text-foreground">
                  {file.name}
                </p>
                <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                  {formatBytes(file.size)}
                </p>
              </div>
              <button
                type="button"
                onClick={reset}
                disabled={busy}
                className={secondaryButton}
              >
                <RefreshIcon className="size-3.5" />
                Change
              </button>
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-foreground/10 pt-4 sm:grid-cols-3">
              <MetaStat label="Duration" value={durationLabel} />
              <MetaStat label="Frame" value={resolutionLabel} />
              <MetaStat
                label="Length check"
                value={
                  meta?.duration == null ? (
                    'Checked on server'
                  ) : lengthOk ? (
                    <span className="inline-flex items-center gap-1.5 text-status-strong">
                      <CheckIcon className="size-3" strokeWidth={2.2} />
                      Inside 3–20 s
                    </span>
                  ) : (
                    'Out of range'
                  )
                }
              />
            </dl>
          </div>
        )}

        {error && !file ? <ErrorNote message={error} /> : null}

        {file ? (
          <>
            <fieldset disabled={busy} className="flex flex-col gap-4 border-0 p-0">
              <div>
                <legend className={labelClass}>Frame rate</legend>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {FPS_OPTIONS.map((option) => {
                    const active = fps === option
                    return (
                      <button
                        key={option}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setFps(option)}
                        className={cn(
                          'border px-2.5 py-2.5 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] transition-colors disabled:pointer-events-none disabled:opacity-50',
                          active
                            ? 'border-foreground bg-foreground text-background'
                            : 'border-foreground/20 bg-card text-foreground hover:border-foreground',
                        )}
                      >
                        {option} fps
                      </button>
                    )
                  })}
                </div>
              </div>

              <div>
                <span id="gif-width-label" className={labelClass}>
                  Width
                </span>
                <div className="mt-2 grid grid-cols-3 gap-2" role="group" aria-labelledby="gif-width-label">
                  {WIDTH_OPTIONS.map((option) => {
                    const active = width === option
                    return (
                      <button
                        key={option}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setWidth(option)}
                        className={cn(
                          'border px-2.5 py-2.5 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] transition-colors disabled:pointer-events-none disabled:opacity-50',
                          active
                            ? 'border-foreground bg-foreground text-background'
                            : 'border-foreground/20 bg-card text-foreground hover:border-foreground',
                        )}
                      >
                        {option} px
                      </button>
                    )
                  })}
                </div>
                <p className="mt-2 text-[12.5px] leading-relaxed text-muted-foreground">
                  Taller clips keep their proportions. Output never upscales past the source width.
                </p>
              </div>
            </fieldset>

            <button
              type="button"
              onClick={handleConvert}
              disabled={busy || phase === 'reading'}
              className={cn(primaryButton, 'w-full')}
            >
              <span>
                {phase === 'uploading'
                  ? 'Uploading clip…'
                  : phase === 'encoding'
                    ? 'Encoding GIF…'
                    : result
                      ? 'Rebuild GIF'
                      : 'Convert to GIF'}
              </span>
              <ArrowDownIcon className="size-4" />
            </button>

            {error && file ? <ErrorNote message={error} /> : null}

            <p className="border-t border-foreground/10 pt-4 font-mono text-[10px] uppercase leading-relaxed tracking-[0.08em] text-muted-foreground">
              Clips are held in temporary storage for 30 minutes. GIFs loop forever.
            </p>
          </>
        ) : (
          <div className="border border-foreground/15 bg-background p-4 sm:p-5">
            <p className={labelClass}>Clip rules</p>
            <ul className="mt-3 flex flex-col gap-2.5">
              {[
                'Any video clip from 3 to 20 seconds.',
                'MP4, WebM or MOV, up to 50 MB.',
                'Palette-optimised GIF at 10, 15 or 20 frames per second.',
                'Pick 320, 480 or 640 px wide output.',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-[13px] leading-relaxed text-foreground">
                  <span aria-hidden="true" className="mt-[7px] size-1.5 shrink-0 bg-accent" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="min-w-0">
        {working ? (
          <ProcessPanel
            title={processTitle}
            description={processDescription}
            steps={steps}
            elapsedSeconds={elapsed}
            note={file ? `Source: ${file.name} · held for 30 minutes, then deleted` : undefined}
          />
        ) : phase === 'done' && result ? (
          <div className="flex h-full min-h-[300px] flex-col gap-4 border border-foreground/15 bg-background p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className={labelClass}>Output</p>
                <p className="mt-1 truncate text-[15px] font-bold tracking-[-0.01em] text-foreground">
                  {result.file.name}
                </p>
              </div>
              <span className="shrink-0 border border-foreground bg-accent px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-accent-foreground">
                GIF
              </span>
            </div>

            <div className="bg-checker flex min-h-[240px] items-center justify-center overflow-hidden border border-foreground/15 p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                key={result.file.id}
                src={result.file.url}
                alt={`Looping GIF made from ${file?.name ?? 'your clip'}`}
                className="max-h-[320px] w-auto max-w-full"
              />
            </div>

            <dl className="flex flex-wrap gap-x-8 gap-y-3 border-t border-foreground/10 pt-3">
              <MetaStat label="Dimensions" value={`${result.width} × ${result.height ?? '—'}`} />
              <MetaStat label="Frame rate" value={`${result.fps} fps`} />
              <MetaStat label="Size" value={formatBytes(result.file.size)} />
              <MetaStat label="Clip" value={formatDurationPrecise(result.sourceDuration)} />
            </dl>

            <div className="mt-auto flex flex-col gap-2 pt-1 sm:flex-row sm:items-stretch">
              <a href={result.file.downloadUrl} download className={cn(primaryButton, 'flex-1')}>
                <span>Download GIF</span>
                <ArrowDownIcon className="size-4" />
              </a>
              <button type="button" onClick={reset} className={secondaryButton}>
                <RefreshIcon className="size-3.5" />
                Start over
              </button>
            </div>
          </div>
        ) : file && meta?.previewUrl ? (
          <div className="flex h-full min-h-[300px] flex-col gap-3 border border-foreground/15 bg-background p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <span className={labelClass}>Clip preview</span>
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                Not converted yet
              </span>
            </div>
            <div className="flex flex-1 items-center justify-center overflow-hidden border border-foreground/15 bg-foreground">
              <video
                src={meta.previewUrl}
                controls
                muted
                loop
                playsInline
                preload="metadata"
                className="max-h-[340px] w-full object-contain"
              />
            </div>
            <p className="text-[12.5px] leading-relaxed text-muted-foreground">
              {lengthOk
                ? 'Clip length checks out. Pick your settings on the left and convert.'
                : 'Pick your settings on the left and convert. The server re-checks the clip length.'}
            </p>
          </div>
        ) : file && meta && !meta.previewUrl ? (
          <div className="flex h-full min-h-[300px] flex-col justify-center gap-3 border border-foreground/15 bg-background p-5 sm:p-6">
            <p className={labelClass}>Preview unavailable</p>
            <p className="text-[15px] font-bold tracking-[-0.01em] text-foreground">
              Your browser cannot decode a preview of this clip.
            </p>
            <p className="max-w-prose text-[13px] leading-relaxed text-muted-foreground">
              The server uses its own decoder, so you can still convert it. The clip length and frame
              size will be checked there.
            </p>
          </div>
        ) : (
          <EmptyStage
            label="Output / awaiting clip"
            hint="Choose a clip to preview it here, then convert it into a looping GIF with a download button."
            icon={<FilmIcon className="size-5" />}
          />
        )}
      </div>
    </div>
  )
}
