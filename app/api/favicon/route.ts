import { NextRequest, NextResponse } from 'next/server'
import { errorResponse } from '@/lib/api-utils'
import { fetchFavicon } from '@/lib/favicon'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try {
    const target = request.nextUrl.searchParams.get('url') ?? ''
    const result = await fetchFavicon(target)
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    return errorResponse(error)
  }
}
