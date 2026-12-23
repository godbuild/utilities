import { NextRequest, NextResponse } from 'next/server'
import { errorResponse, readJson, stringField } from '@/lib/api-utils'
import { UserError } from '@/lib/errors'
import { baseName, fileExtension } from '@/lib/format'
import { buildPdfFromDocx, buildPdfFromText } from '@/lib/pdf/build-pdf'
import { readStoredFile, saveFile, TEMP_TTL_MINUTES, toResultFile } from '@/lib/temp-store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

function decodeText(buffer: Buffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer)
  } catch {
    return new TextDecoder('windows-1252').decode(buffer)
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await readJson(request)
    const fileId = stringField(body, 'fileId')

    const stored = await readStoredFile(fileId)
    if (!stored) throw new UserError('That upload has expired. Please choose the file again.', 404)
    if (stored.meta.kind !== 'document') throw new UserError('Only .docx and .txt files can be converted.', 400)

    const extension = fileExtension(stored.meta.name)
    if (extension !== 'docx' && extension !== 'txt') {
      throw new UserError('Only .docx and .txt files can be converted.', 415)
    }

    const title = baseName(stored.meta.name)
    const built =
      extension === 'docx'
        ? await buildPdfFromDocx(stored.buffer, title)
        : await buildPdfFromText(decodeText(stored.buffer), title)

    const result = await saveFile({
      buffer: built.buffer,
      name: `${title}.pdf`,
      mime: 'application/pdf',
      kind: 'pdf',
    })

    return NextResponse.json({
      file: toResultFile(result),
      pages: built.pages,
      expiresInMinutes: TEMP_TTL_MINUTES,
    })
  } catch (error) {
    return errorResponse(error)
  }
}
