import { NextRequest, NextResponse } from 'next/server'
import { errorResponse, readJson, stringField } from '@/lib/api-utils'
import { applyCutoutBackground, createCutout } from '@/lib/cutout'
import { UserError } from '@/lib/errors'
import { baseName } from '@/lib/format'
import {
  findStoredByRef,
  readStoredFile,
  saveFile,
  TEMP_TTL_MINUTES,
  toResultFile,
} from '@/lib/temp-store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

function readPngDimensions(png: Buffer): { width: number; height: number } | null {
  if (png.length < 24) return null
  if (png[0] !== 0x89 || png[1] !== 0x50 || png[2] !== 0x4e || png[3] !== 0x47) return null
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) }
}

function parseBackground(value: unknown): string {
  if (value === undefined || value === null || value === 'transparent') return 'transparent'
  if (typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value)) return value.toLowerCase()
  throw new UserError('Unsupported background color.', 400)
}

export async function POST(request: NextRequest) {
  try {
    const body = await readJson(request)
    const fileId = stringField(body, 'fileId')
    const background = parseBackground(body.background)

    const stored = await readStoredFile(fileId)
    if (!stored) throw new UserError('That upload has expired. Please choose the image again.', 404)
    if (stored.meta.kind !== 'image') throw new UserError('Only images can be cut out.', 400)

    const base = baseName(stored.meta.name)

    let alphaBuffer: Buffer
    let cached = false
    const existingAlpha = await findStoredByRef('alpha', stored.meta.id)

    if (existingAlpha) {
      const alphaFile = await readStoredFile(existingAlpha.id)
      if (alphaFile) {
        alphaBuffer = alphaFile.buffer
        cached = true
      } else {
        const cutout = await createCutout(stored.buffer)
        alphaBuffer = cutout.png
        await saveFile({
          buffer: cutout.png,
          name: `${base}-alpha.png`,
          mime: 'image/png',
          kind: 'alpha',
          ref: stored.meta.id,
        })
      }
    } else {
      const cutout = await createCutout(stored.buffer)
      alphaBuffer = cutout.png
      await saveFile({
        buffer: cutout.png,
        name: `${base}-alpha.png`,
        mime: 'image/png',
        kind: 'alpha',
        ref: stored.meta.id,
      })
    }

    const dimensions = readPngDimensions(alphaBuffer)
    if (!dimensions) throw new UserError('The cutout could not be produced.', 500)

    const finalBuffer = await applyCutoutBackground(alphaBuffer, background)

    const result = await saveFile({
      buffer: finalBuffer,
      name: `${base}-cutout.png`,
      mime: 'image/png',
      kind: 'cutout',
    })

    return NextResponse.json({
      file: toResultFile(result),
      width: dimensions.width,
      height: dimensions.height,
      background,
      cached,
      expiresInMinutes: TEMP_TTL_MINUTES,
    })
  } catch (error) {
    return errorResponse(error)
  }
}
