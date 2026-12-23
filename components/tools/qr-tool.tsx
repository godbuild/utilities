'use client'

import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { errorMessage, fetchFavicon } from '@/lib/client'
import { cn } from '@/lib/cn'
import { ArrowDownIcon } from '@/components/ui/icons'
import { Switch } from '@/components/ui/switch'
import { MetaStat } from '@/components/ui/stage'
import { inputClass, labelClass, primaryButton } from '@/components/ui/styles'

const QR_SIZE = 1024
const MAX_INPUT = 1024

interface ResolvedIcon {
  domain: string
  title: string
  dataUrl: string
}

type IconState = 'idle' | 'loading' | 'ready' | 'error'

function faviconTarget(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed || /\s/.test(trimmed)) return null

  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed)
  if (!hasScheme && !/^[^\s/]+\.[^\s/]+/.test(trimmed)) return null

  try {
    const url = new URL(hasScheme ? trimmed : `https://${trimmed}`)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return url.toString()
  } catch {
    return null
  }
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  const r = Math.min(radius, width / 2, height / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + width, y, x + width, y + height, r)
  ctx.arcTo(x + width, y + height, x, y + height, r)
  ctx.arcTo(x, y + height, x, y, r)
  ctx.arcTo(x, y, x + width, y, r)
  ctx.closePath()
}

function drawCenterIcon(ctx: CanvasRenderingContext2D, image: HTMLImageElement, size: number) {
  const plate = Math.round(size * 0.24)
  const x = Math.round((size - plate) / 2)
  const y = x
  const radius = Math.round(plate * 0.16)
  const inset = Math.round(plate * 0.17)

  ctx.save()
  roundedRectPath(ctx, x, y, plate, plate, radius)
  ctx.fillStyle = '#ffffff'
  ctx.fill()
  ctx.strokeStyle = '#14171b'
  ctx.lineWidth = Math.max(3, Math.round(size * 0.005))
  ctx.stroke()

  const iconBox = plate - inset * 2
  const iconX = x + inset
  const iconY = y + inset
  roundedRectPath(ctx, iconX, iconY, iconBox, iconBox, Math.round(radius * 0.6))
  ctx.clip()

  const ratio = Math.min(iconBox / image.naturalWidth, iconBox / image.naturalHeight)
  const drawWidth = image.naturalWidth * ratio
  const drawHeight = image.naturalHeight * ratio
  ctx.drawImage(
    image,
    iconX + (iconBox - drawWidth) / 2,
    iconY + (iconBox - drawHeight) / 2,
    drawWidth,
    drawHeight,
  )
  ctx.restore()
}

function downloadName(value: string, withIcon: boolean): string {
  const trimmed = value.trim()
  let base = 'qr-code'

  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) || /^[^\s/]+\.[^\s/]+/.test(trimmed)) {
    const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
    try {
      const host = new URL(candidate).hostname.replace(/^www\./, '')
      if (host) base = host.replace(/[^a-z0-9.-]+/gi, '-')
    } catch {
      // Keep the generic name.
    }
  }

  return `${base}-qr${withIcon ? '-icon' : ''}.png`
}

export function QrTool() {
  const [value, setValue] = useState('https://example.com')
  const [useIcon, setUseIcon] = useState(true)
  const [icon, setIcon] = useState<ResolvedIcon | null>(null)
  const [iconImage, setIconImage] = useState<HTMLImageElement | null>(null)
  const [iconState, setIconState] = useState<IconState>('idle')
  const [iconMessage, setIconMessage] = useState('')
  const [qrReady, setQrReady] = useState(false)
  const [qrError, setQrError] = useState('')
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const hasText = value.trim().length > 0

  useEffect(() => {
    if (!useIcon) {
      setIcon(null)
      setIconImage(null)
      setIconState('idle')
      setIconMessage('The code renders without a center icon.')
      return
    }

    const target = faviconTarget(value)
    if (!target) {
      setIcon(null)
      setIconImage(null)
      setIconState('idle')
      setIconMessage('Only web links can supply an icon — plain text still encodes fine.')
      return
    }

    const controller = new AbortController()
    let disposed = false
    setIcon(null)
    setIconImage(null)
    setIconState('loading')
    setIconMessage('')

    const timer = window.setTimeout(async () => {
      try {
        const result = await fetchFavicon(target, controller.signal)
        if (disposed) return

        const image = new Image()
        image.decoding = 'async'
        image.onload = () => {
          if (disposed) return
          setIcon({ domain: result.domain, title: result.title, dataUrl: result.icon })
          setIconImage(image)
          setIconState('ready')
        }
        image.onerror = () => {
          if (disposed) return
          setIcon(null)
          setIconImage(null)
          setIconState('error')
          setIconMessage('The site icon could not be drawn — the code renders without it.')
        }
        image.src = result.icon
      } catch (error) {
        if (disposed || (error as Error).name === 'AbortError') return
        setIcon(null)
        setIconImage(null)
        setIconState('error')
        setIconMessage(errorMessage(error))
      }
    }, 550)

    return () => {
      disposed = true
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [value, useIcon])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const text = value.trim()
    if (!text) {
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      setQrError('')
      setQrReady(false)
      return
    }

    let cancelled = false
    const iconForDraw = useIcon ? iconImage : null

    QRCode.toCanvas(canvas, text, {
      errorCorrectionLevel: 'H',
      margin: 4,
      width: QR_SIZE,
      color: { dark: '#14171b', light: '#ffffff' },
    })
      .then(() => {
        if (cancelled) return
        if (iconForDraw && iconForDraw.naturalWidth > 0 && iconForDraw.naturalHeight > 0) {
          drawCenterIcon(ctx, iconForDraw, QR_SIZE)
        }
        setQrError('')
        setQrReady(true)
      })
      .catch(() => {
        if (cancelled) return
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        setQrError('That text is too long to fit in a QR code. Shorten it a little.')
        setQrReady(false)
      })

    return () => {
      cancelled = true
    }
  }, [value, useIcon, iconImage])

  const handleDownload = () => {
    const canvas = canvasRef.current
    if (!canvas || !qrReady) return

    canvas.toBlob((blob) => {
      if (!blob) {
        setQrError('The PNG could not be generated. Try again.')
        return
      }
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = downloadName(value, Boolean(useIcon && iconImage))
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1500)
    }, 'image/png')
  }

  const iconAttached = iconState === 'ready' && Boolean(icon) && Boolean(iconImage)

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-8">
      <div className="flex min-w-0 flex-col gap-6">
        <div className="flex flex-col gap-2">
          <label htmlFor="qr-destination" className={labelClass}>
            Destination
          </label>
          <input
            id="qr-destination"
            type="text"
            value={value}
            onChange={(event) => setValue(event.target.value.slice(0, MAX_INPUT))}
            placeholder="https://example.com or any text"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            maxLength={MAX_INPUT}
            className={inputClass}
          />
          <p className="text-[13px] leading-relaxed text-muted-foreground">
            Paste a link or type any text to encode. The code updates as you go.
          </p>
        </div>

        <div className="border border-foreground/15 bg-background p-4">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p id="qr-icon-label" className="text-[15px] font-semibold tracking-[-0.01em] text-foreground">
                Site icon at center
              </p>
              <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                Look up the favicon for the address and set it in the middle of the code.
              </p>
            </div>
            <Switch checked={useIcon} onChange={setUseIcon} labelledBy="qr-icon-label" />
          </div>

          <div
            aria-live="polite"
            className="mt-3 flex min-h-7 items-center gap-2 border-t border-foreground/10 pt-3 text-[12.5px] leading-snug text-muted-foreground"
          >
            {!useIcon ? (
              <span>{iconMessage || 'The code renders without a center icon.'}</span>
            ) : iconState === 'loading' ? (
              <>
                <span aria-hidden="true" className="size-2.5 shrink-0 animate-blink-square border border-foreground bg-accent" />
                <span>Looking up site icon…</span>
              </>
            ) : iconAttached && icon ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={icon.dataUrl}
                  alt=""
                  className="size-5 shrink-0 border border-foreground/15 bg-paper object-contain p-0.5"
                />
                <span className="shrink-0 font-mono text-[11px] uppercase tracking-[0.08em] text-foreground">
                  {icon.domain}
                </span>
                <span className="truncate">{icon.title ? `· ${icon.title}` : '· favicon attached'}</span>
              </>
            ) : iconState === 'error' ? (
              <span className="text-status-medium">{iconMessage || 'No site icon found — the code renders without one.'}</span>
            ) : (
              <span>{iconMessage || 'Waiting for a link…'}</span>
            )}
          </div>
        </div>

        <dl className="grid grid-cols-1 gap-4 border-t border-foreground/15 pt-4 min-[420px]:grid-cols-3">
          <MetaStat label="Error correction" value="Level H · 30%" />
          <MetaStat label="Quiet zone" value="4 modules" />
          <MetaStat label="Output" value="1024 px PNG" />
        </dl>
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <div className="border border-foreground/15 bg-background p-4">
          <div className="flex items-center justify-between gap-3">
            <span className={labelClass}>Preview</span>
            <span
              className={cn(
                'flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em]',
                qrReady ? 'text-status-strong' : 'text-muted-foreground',
              )}
            >
              <span
                aria-hidden="true"
                className={cn('size-1.5', qrReady ? 'bg-status-strong' : 'border border-foreground/30')}
              />
              {qrReady ? 'Ready' : 'Idle'}
            </span>
          </div>

          <div className="relative mx-auto mt-4 w-full max-w-[272px]">
            <div className="border border-foreground/15 bg-paper p-2">
              <canvas
                ref={canvasRef}
                width={QR_SIZE}
                height={QR_SIZE}
                className="block aspect-square h-auto w-full"
                role="img"
                aria-label={hasText ? `QR code for ${value.trim()}` : 'QR code preview'}
              />
            </div>
            {!hasText ? (
              <div className="absolute inset-0 flex items-center justify-center bg-background/85 p-4">
                <span className="border border-dashed border-foreground/30 bg-card px-3 py-2 text-center font-mono text-[10px] uppercase leading-relaxed tracking-[0.14em] text-muted-foreground">
                  Enter a link
                  <br />
                  or text
                </span>
              </div>
            ) : null}
          </div>

          <p
            className={cn(
              'mt-3 min-h-5 text-center text-[12px] leading-snug',
              qrError ? 'text-status-weak' : 'text-muted-foreground',
            )}
          >
            {qrError
              ? qrError
              : hasText
                ? iconAttached
                  ? 'Icon set in the center · scannable at 30% damage'
                  : 'Standard code · no center icon'
                : 'Your code appears here live.'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownload}
          disabled={!qrReady || Boolean(qrError)}
          className={cn(primaryButton, 'w-full')}
        >
          <span>Download PNG</span>
          <ArrowDownIcon className="size-4" />
        </button>

        <p className="text-center font-mono text-[10px] uppercase leading-relaxed tracking-[0.08em] text-muted-foreground">
          1024 × 1024 px · saved straight to your device
        </p>
      </div>
    </div>
  )
}
