import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { NextRequest, NextResponse } from 'next/server'
import { errorResponse, readJson, stringField } from '@/lib/api-utils'
import { UserError } from '@/lib/errors'
import {
  convertVideoToGif,
  GIF_FPS_OPTIONS,
  GIF_MAX_SECONDS,
  GIF_MIN_SECONDS,
  GIF_WIDTH_OPTIONS,
  probeVideo,
} from '@/lib/ffmpeg'
import { baseName, fileExtension } from '@/lib/format'
import { readStoredFile, saveFile, TEMP_TTL_MINUTES, toResultFile } from '@/lib/temp-store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

function parseOption(value: unknown, allowed: readonly number[], fallback: number, label: string): number {
  if (value === undefined || value === null) return fallback
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || !allowed.includes(parsed)) {
    throw new UserError(`Choose a valid ${label}.`, 400)
  }
  return parsed
}

export async function POST(request: NextRequest) {
  let workingDirectory: string | null = null

  try {
    const body = await readJson(request)
    const fileId = stringField(body, 'fileId')
    const fps = parseOption(body.fps, GIF_FPS_OPTIONS, 10, 'frame rate')
    const requestedWidth = parseOption(body.width, GIF_WIDTH_OPTIONS, 480, 'width')

    const stored = await readStoredFile(fileId)
    if (!stored) throw new UserError('That upload has expired. Please choose the video again.', 404)
    if (stored.meta.kind !== 'video') throw new UserError('Only videos can be turned into GIFs.', 400)

    workingDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'utilities-gif-'))
    const extension = fileExtension(stored.meta.name) || 'mp4'
    const inputPath = path.join(workingDirectory, `input.${extension}`)
    const outputPath = path.join(workingDirectory, 'output.gif')
    await fs.writeFile(inputPath, stored.buffer)

    const info = await probeVideo(inputPath)

    if (info.duration < GIF_MIN_SECONDS) {
      throw new UserError(
        `Clips must be at least ${GIF_MIN_SECONDS} seconds long. This one is ${info.duration.toFixed(1)}s.`,
        422,
      )
    }
    if (info.duration > GIF_MAX_SECONDS) {
      throw new UserError(
        `Clips must be ${GIF_MAX_SECONDS} seconds or shorter. This one is ${info.duration.toFixed(1)}s.`,
        422,
      )
    }

    let targetWidth = requestedWidth
    if (info.width > 0 && requestedWidth > info.width) {
      targetWidth = Math.max(2, info.width - (info.width % 2))
    }

    await convertVideoToGif(inputPath, outputPath, { fps, width: targetWidth })

    const gifBuffer = await fs.readFile(outputPath)
    if (gifBuffer.length === 0) throw new UserError('The GIF encoder returned an empty file.', 500)

    const base = baseName(stored.meta.name)
    const result = await saveFile({
      buffer: gifBuffer,
      name: `${base}.gif`,
      mime: 'image/gif',
      kind: 'gif',
    })

    const height =
      info.width > 0 ? Math.max(2, Math.round((info.height / info.width) * targetWidth)) : null

    return NextResponse.json({
      file: toResultFile(result),
      fps,
      width: targetWidth,
      height,
      sourceDuration: Number(info.duration.toFixed(2)),
      expiresInMinutes: TEMP_TTL_MINUTES,
    })
  } catch (error) {
    return errorResponse(error)
  } finally {
    if (workingDirectory) await fs.rm(workingDirectory, { recursive: true, force: true }).catch(() => undefined)
  }
}
