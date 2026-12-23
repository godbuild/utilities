'use client'

import { Activity, useCallback, useEffect, useState, type ComponentType, type KeyboardEvent, type SVGProps } from 'react'
import type { ToolId } from '@/lib/types'
import { cn } from '@/lib/cn'
import { ToolPlate } from '@/components/tool-plate'
import {
  CutoutIcon,
  DocIcon,
  FilmIcon,
  KeyIcon,
  QrIcon,
} from '@/components/ui/icons'
import { QrTool } from '@/components/tools/qr-tool'
import { PasswordTool } from '@/components/tools/password-tool'
import { PdfTool } from '@/components/tools/pdf-tool'
import { CutoutTool } from '@/components/tools/cutout-tool'
import { GifTool } from '@/components/tools/gif-tool'

interface ToolDefinition {
  id: ToolId
  index: string
  title: string
  short: string
  blurb: string
  meta: string
  icon: ComponentType<SVGProps<SVGSVGElement>>
}

const TOOLS: ToolDefinition[] = [
  {
    id: 'qr',
    index: '01',
    title: 'QR Studio',
    short: 'QR Codes',
    blurb: "Link to PNG, with the site's icon at center.",
    meta: 'PNG · 1024 PX · EC LEVEL H',
    icon: QrIcon,
  },
  {
    id: 'password',
    index: '02',
    title: 'Keypress',
    short: 'Passwords',
    blurb: 'Mint a password or grade one you already have.',
    meta: 'MINT + GRADE · LOCAL ONLY',
    icon: KeyIcon,
  },
  {
    id: 'pdf',
    index: '03',
    title: 'Paper Press',
    short: 'Docs → PDF',
    blurb: 'DOCX and TXT typeset into a clean PDF.',
    meta: 'DOCX · TXT · MAX 10 MB',
    icon: DocIcon,
  },
  {
    id: 'cutout',
    index: '04',
    title: 'Cutout',
    short: 'Cutout',
    blurb: 'Lift people, products, pets and more off their background.',
    meta: 'PNG · TRANSPARENT · MAX 12 MB',
    icon: CutoutIcon,
  },
  {
    id: 'gif',
    index: '05',
    title: 'Reel → GIF',
    short: 'Video → GIF',
    blurb: 'A 3 to 20 second clip turned into a looping GIF.',
    meta: 'MP4 · WEBM · MOV · 3–20 S',
    icon: FilmIcon,
  },
]

const TOOL_IDS: ToolId[] = TOOLS.map((tool) => tool.id)

function isToolId(value: string): value is ToolId {
  return (TOOL_IDS as string[]).includes(value)
}

function renderTool(id: ToolId) {
  switch (id) {
    case 'qr':
      return <QrTool />
    case 'password':
      return <PasswordTool />
    case 'pdf':
      return <PdfTool />
    case 'cutout':
      return <CutoutTool />
    case 'gif':
      return <GifTool />
  }
}

export function Workbench() {
  const [active, setActive] = useState<ToolId>('qr')

  useEffect(() => {
    const readHash = () => {
      const fromHash = window.location.hash.replace(/^#/, '')
      if (isToolId(fromHash)) setActive(fromHash)
    }
    readHash()
    window.addEventListener('hashchange', readHash)
    return () => window.removeEventListener('hashchange', readHash)
  }, [])

  const selectTool = useCallback((id: ToolId) => {
    setActive(id)
    const nextHash = `#${id}`
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, '', nextHash)
    }
  }, [])

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentId: ToolId) => {
    let nextIndex: number | null = null
    const currentIndex = TOOL_IDS.indexOf(currentId)

    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (currentIndex + 1) % TOOL_IDS.length
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = (currentIndex - 1 + TOOL_IDS.length) % TOOL_IDS.length
    } else if (event.key === 'Home') {
      nextIndex = 0
    } else if (event.key === 'End') {
      nextIndex = TOOL_IDS.length - 1
    }

    if (nextIndex === null) return
    event.preventDefault()
    const nextId = TOOL_IDS[nextIndex]
    selectTool(nextId)
    const rail = event.currentTarget.closest('[role="tablist"]')
    rail?.querySelector<HTMLButtonElement>(`[data-tool-tab="${nextId}"]`)?.focus()
  }

  return (
    <section
      id="workbench"
      aria-label="Tool workbench"
      className="mx-auto w-full max-w-[1360px] px-4 pb-16 sm:px-6 lg:px-10 lg:pb-24"
    >
      <div className="grid items-start gap-6 lg:grid-cols-[268px_minmax(0,1fr)] lg:gap-8 xl:grid-cols-[288px_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-20">
          <nav
            aria-label="Tools"
            className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0 lg:hidden"
          >
            {TOOLS.map((tool) => {
              const isActive = active === tool.id
              return (
                <button
                  key={tool.id}
                  type="button"
                  aria-current={isActive ? 'true' : undefined}
                  onClick={() => selectTool(tool.id)}
                  className={cn(
                    'flex shrink-0 items-center gap-2 border px-3 py-2 font-mono text-[10px] font-medium uppercase tracking-[0.12em] transition-colors',
                    isActive
                      ? 'border-foreground bg-foreground text-background'
                      : 'border-foreground/20 bg-card text-foreground hover:border-foreground',
                  )}
                >
                  <span className={isActive ? 'text-accent' : 'text-muted-foreground'}>{tool.index}</span>
                  {tool.short}
                </button>
              )
            })}
          </nav>

          <div className="hidden lg:block">
            <div className="flex items-center justify-between border-b border-foreground pb-2.5">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-foreground">
                Index
              </span>
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                05 tools
              </span>
            </div>

            <div
              role="tablist"
              aria-label="Tools"
              aria-orientation="vertical"
              className="flex flex-col border-b border-foreground/15"
            >
              {TOOLS.map((tool) => {
                const isActive = active === tool.id
                return (
                  <button
                    key={tool.id}
                    id={`tab-${tool.id}`}
                    data-tool-tab={tool.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-controls={`panel-${tool.id}`}
                    tabIndex={isActive ? 0 : -1}
                    onClick={() => selectTool(tool.id)}
                    onKeyDown={(event) => handleTabKeyDown(event, tool.id)}
                    className={cn(
                      'group flex w-full items-start gap-3.5 border-b border-foreground/15 px-3.5 py-4 text-left transition-colors last:border-b-0',
                      isActive ? 'bg-foreground text-background' : 'text-foreground hover:bg-card',
                    )}
                  >
                    <span
                      className={cn(
                        'pt-0.5 font-mono text-[11px] font-medium leading-5 tracking-[0.06em]',
                        isActive ? 'text-accent' : 'text-muted-foreground group-hover:text-foreground',
                      )}
                    >
                      {tool.index}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-bold leading-5 tracking-[-0.01em]">
                        {tool.title}
                      </span>
                      <span
                        className={cn(
                          'mt-1 block text-[12.5px] leading-snug',
                          isActive ? 'text-background/70' : 'text-muted-foreground',
                        )}
                      >
                        {tool.blurb}
                      </span>
                    </span>
                    <span
                      aria-hidden="true"
                      className={cn(
                        'mt-1.5 size-1.5 shrink-0',
                        isActive ? 'bg-accent' : 'bg-transparent group-hover:bg-foreground/25',
                      )}
                    />
                  </button>
                )
              })}
            </div>

            <div className="mt-5 border border-foreground/15 bg-card p-3.5">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-foreground">
                Temp vault
              </p>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
                Uploads and results self-destruct after 30 minutes. No account, no history.
              </p>
            </div>
          </div>
        </div>

        <div className="min-w-0">
          {TOOLS.map((tool) => {
            const isActive = active === tool.id
            return (
              <Activity key={tool.id} mode={isActive ? 'visible' : 'hidden'}>
                <div
                  id={`panel-${tool.id}`}
                  role="tabpanel"
                  aria-labelledby={`tab-${tool.id}`}
                  tabIndex={-1}
                  className={isActive ? 'animate-rise focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent' : undefined}
                >
                  <ToolPlate index={tool.index} title={tool.title} meta={tool.meta}>
                    {renderTool(tool.id)}
                  </ToolPlate>
                </div>
              </Activity>
            )
          })}
        </div>
      </div>
    </section>
  )
}
