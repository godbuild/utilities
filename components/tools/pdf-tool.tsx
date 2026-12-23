'use client'

import { useState } from 'react'
import { errorMessage, postJson, uploadFile, type PdfResponse } from '@/lib/client'
import { cn } from '@/lib/cn'
import { fileExtension, formatBytes } from '@/lib/format'
import { useElapsed } from '@/hooks/use-elapsed'
import { Dropzone } from '@/components/ui/dropzone'
import { ArrowDownIcon, DocIcon, RefreshIcon } from '@/components/ui/icons'
import { ProcessPanel, type ProcessStep } from '@/components/ui/process-panel'
import { EmptyStage, ErrorNote, MetaStat } from '@/components/ui/stage'
import { labelClass, primaryButton, secondaryButton } from '@/components/ui/styles'

const MAX_BYTES = 10 * 1024 * 1024

const CARRY_OVER = [
  'Headings, paragraphs, bold and italic',
  'Bulleted and numbered lists',
  'Tables rendered as clean rows',
  'PNG and JPEG images',
  'Embedded fonts on A4 pages',
]

type Phase = 'idle' | 'uploading' | 'converting' | 'done' | 'error'

export function PdfTool() {
  const [phase, setPhase] = useState<Phase>('idle')
  const [error, setError] = useState('')
  const [result, setResult] = useState<PdfResponse | null>(null)
  const [sourceName, setSourceName] = useState('')

  const busy = phase === 'uploading' || phase === 'converting'
  const elapsed = useElapsed(busy)

  const reset = () => {
    setPhase('idle')
    setError('')
    setResult(null)
    setSourceName('')
  }

  const handleFile = async (file: File) => {
    const extension = fileExtension(file.name)
    if (extension !== 'docx' && extension !== 'txt') {
      setSourceName('')
      setResult(null)
      setError('Only .docx and .txt files can be converted here.')
      setPhase('error')
      return
    }
    if (file.size === 0) {
      setSourceName('')
      setResult(null)
      setError('That file is empty.')
      setPhase('error')
      return
    }
    if (file.size > MAX_BYTES) {
      setSourceName('')
      setResult(null)
      setError('That file is larger than the 10 MB limit.')
      setPhase('error')
      return
    }

    setSourceName(file.name)
    setResult(null)
    setError('')
    setPhase('uploading')

    try {
      const uploaded = await uploadFile(file, 'document')
      setPhase('converting')
      const response = await postJson<PdfResponse>('/api/pdf', { fileId: uploaded.id })
      setResult(response)
      setPhase('done')
    } catch (caught) {
      setError(errorMessage(caught))
      setPhase('error')
    }
  }

  const steps: ProcessStep[] =
    phase === 'uploading'
      ? [
          { label: 'Upload to temp vault', state: 'active' },
          { label: 'Typeset PDF', state: 'pending' },
          { label: 'Store result', state: 'pending' },
        ]
      : [
          { label: 'Upload to temp vault', state: 'done' },
          { label: 'Typeset PDF', state: 'active' },
          { label: 'Store result', state: 'pending' },
        ]

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:gap-8">
      <div className="flex min-w-0 flex-col gap-5">
        <Dropzone
          accept=".docx,.txt,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
          title={busy ? 'Working on your document…' : 'Drop a .docx or .txt here'}
          hint="Or click to browse. Up to 10 MB."
          formats={['DOCX', 'TXT']}
          icon={<DocIcon className="size-5" />}
          onFile={handleFile}
          disabled={busy}
        />

        {error && !sourceName ? <ErrorNote message={error} /> : null}

        <div className="border border-foreground/15 bg-background p-4 sm:p-5">
          <p className={labelClass}>What carries over</p>
          <ul className="mt-3 flex flex-col gap-2.5">
            {CARRY_OVER.map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-[13px] leading-relaxed text-foreground">
                <span aria-hidden="true" className="mt-[7px] size-1.5 shrink-0 bg-accent" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 border-t border-foreground/10 pt-3 text-[12.5px] leading-relaxed text-muted-foreground">
            The upload and the finished PDF sit in temporary storage and both self-destruct after 30
            minutes.
          </p>
        </div>
      </div>

      <div className="min-w-0">
        {busy ? (
          <ProcessPanel
            title={phase === 'uploading' ? 'Uploading to the temp vault' : 'Typesetting your PDF'}
            description={
              phase === 'uploading'
                ? 'Sending the document to the server for conversion.'
                : 'Reading the structure, wrapping lines and embedding fonts.'
            }
            steps={steps}
            elapsedSeconds={elapsed}
            note={`Source: ${sourceName} · held for 30 minutes, then deleted`}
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
                PDF
              </span>
            </div>

            <iframe
              src={`${result.file.url}#view=FitH&toolbar=0&navpanes=0`}
              title={`Preview of ${result.file.name}`}
              className="h-[360px] w-full border border-foreground/15 bg-paper"
            />

            <dl className="flex flex-wrap gap-x-8 gap-y-3 border-t border-foreground/10 pt-3">
              <MetaStat label="Pages" value={result.pages} />
              <MetaStat label="Size" value={formatBytes(result.file.size)} />
              <MetaStat label="Temp vault" value="Expires in 30 min" />
            </dl>

            <div className="mt-auto flex flex-col gap-2 pt-1 sm:flex-row sm:items-stretch">
              <a href={result.file.downloadUrl} download className={cn(primaryButton, 'flex-1')}>
                <span>Download PDF</span>
                <ArrowDownIcon className="size-4" />
              </a>
              <button type="button" onClick={reset} className={secondaryButton}>
                <RefreshIcon className="size-3.5" />
                Convert another
              </button>
            </div>
          </div>
        ) : phase === 'error' && sourceName ? (
          <div className="flex h-full min-h-[300px] flex-col justify-center gap-4 border border-foreground/15 bg-background p-5 sm:p-6">
            <div>
              <p className={labelClass}>Conversion failed</p>
              <p className="mt-1 text-[15px] font-bold tracking-[-0.01em] text-foreground">{sourceName}</p>
            </div>
            <ErrorNote message={error} />
            <div>
              <button type="button" onClick={reset} className={secondaryButton}>
                <RefreshIcon className="size-3.5" />
                Choose another file
              </button>
            </div>
          </div>
        ) : (
          <EmptyStage
            label="Output / awaiting document"
            hint="Pick a .docx or .txt file and the typeset PDF will appear here with a download button."
            icon={<DocIcon className="size-5" />}
          />
        )}
      </div>
    </div>
  )
}
