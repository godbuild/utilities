import { NextRequest, NextResponse } from 'next/server'
import sharp from 'sharp'
import { errorResponse } from '@/lib/api-utils'
import { UserError } from '@/lib/errors'
import { fileExtension } from '@/lib/format'
import { saveFile, TEMP_TTL_MINUTES } from '@/lib/temp-store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type UploadKind = 'image' | 'video' | 'document'

const KIND_LIMITS: Record<UploadKind, number> = {
  image: 12 * 1024 * 1024,
  video: 50 * 1024 * 1024,
  document: 10 * 1024 * 1024,
}

const KIND_TYPES: Record<UploadKind, Record<string, string>> = {
  image: {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
  },
  video: {
    mp4: 'video/mp4',
    webm: 'video/webm',
    mov: 'video/quicktime',
    m4v: 'video/x-m4v',
  },
  document: {
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    txt: 'text/plain',
  },
}

const KIND_LABELS: Record<UploadKind, string> = {
  image: 'PNG, JPG or WebP image',
  video: 'MP4, WebM or MOV video',
  document: 'DOCX or TXT document',
}

function parseKind(value: FormDataEntryValue | null): UploadKind {
  if (value === 'image' || value === 'video' || value === 'document') return value
  throw new UserError('Unknown upload type.', 400)
}

function sanitizeFileName(name: string, extension: string): string {
  const cleaned = name
    .replace(/[\u0000-\u001f\u007f"\\/]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)
  return cleaned || `upload.${extension}`
}

export async function POST(request: NextRequest) {
  try {
    const announcedLength = Number(request.headers.get('content-length') ?? '0')
    const absoluteMax = KIND_LIMITS.video + 2 * 1024 * 1024
    if (Number.isFinite(announcedLength) && announcedLength > absoluteMax) {
      throw new UserError('That upload is too large. Videos are capped at 50 MB.', 413)
    }

    let form: FormData
    try {
      form = await request.formData()
    } catch {
      throw new UserError('The upload could not be read.', 400)
    }

    const kind = parseKind(form.get('kind'))
    const file = form.get('file')

    if (!file || typeof file === 'string') {
      throw new UserError('No file was included in the upload.', 400)
    }

    const limit = KIND_LIMITS[kind]
    if (file.size === 0) throw new UserError('That file is empty.', 400)
    if (file.size > limit) {
      const megabytes = Math.round(limit / (1024 * 1024))
      throw new UserError(`That file is too large. Limit: ${megabytes} MB.`, 413)
    }

    const rawName = sanitizeFileName(file.name || 'upload', 'bin')
    const extension = fileExtension(rawName)
    const allowedTypes = KIND_TYPES[kind]
    const mime = allowedTypes[extension]
    if (!mime) {
      throw new UserError(`Unsupported file type for this tool. Use a ${KIND_LABELS[kind]}.`, 415)
    }

    const buffer = Buffer.from(await file.arrayBuffer())

    if (kind === 'image') {
      try {
        const metadata = await sharp(buffer).metadata()
        if (!metadata.width || !metadata.height) throw new Error('missing dimensions')
      } catch {
        throw new UserError('That image could not be read. Try a PNG, JPG or WebP file.', 422)
      }
    }

    if (kind === 'document') {
      if (extension === 'docx') {
        const signature = buffer.subarray(0, 2).toString('latin1')
        if (signature !== 'PK') {
          throw new UserError('That .docx file looks damaged. Re-save it from your word processor and try again.', 422)
        }
      } else {
        const sample = buffer.subarray(0, 8192)
        if (sample.includes(0)) {
          throw new UserError('That .txt file contains binary data. Upload a plain text file instead.', 422)
        }
      }
    }

    const stored = await saveFile({ buffer, name: rawName, mime, kind })

    return NextResponse.json(
      {
        id: stored.id,
        name: stored.name,
        size: stored.size,
        mime: stored.mime,
        kind: stored.kind,
        expiresInMinutes: TEMP_TTL_MINUTES,
      },
      { status: 201 },
    )
  } catch (error) {
    return errorResponse(error)
  }
}
