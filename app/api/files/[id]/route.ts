import { NextRequest, NextResponse } from 'next/server'
import { errorResponse } from '@/lib/api-utils'
import { readStoredFile } from '@/lib/temp-store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function contentDisposition(type: 'inline' | 'attachment', fileName: string): string {
  const fallback = fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
  return `${type}; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(fileName)}`
}

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params
    const stored = await readStoredFile(id)

    if (!stored) {
      return NextResponse.json(
        { error: 'That file is no longer available. Temporary files expire after 30 minutes.' },
        { status: 404 },
      )
    }

    const download = request.nextUrl.searchParams.get('download') === '1'
    const { meta, buffer } = stored

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': meta.mime,
        'Content-Length': String(meta.size),
        'Content-Disposition': contentDisposition(download ? 'attachment' : 'inline', meta.name),
        'Cache-Control': 'private, no-store, max-age=0',
      },
    })
  } catch (error) {
    return errorResponse(error)
  }
}
