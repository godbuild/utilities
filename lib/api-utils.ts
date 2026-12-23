import { NextResponse } from 'next/server'
import { UserError } from './errors'

export function errorResponse(error: unknown): NextResponse {
  if (error instanceof UserError) {
    return NextResponse.json({ error: error.message }, { status: error.status })
  }
  console.error('[utilities] request failed:', error)
  return NextResponse.json(
    { error: 'Something went wrong on our side. Please try again.' },
    { status: 500 },
  )
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    throw new UserError('Invalid request body.', 400)
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new UserError('Invalid request body.', 400)
  }
  return body as Record<string, unknown>
}

export function stringField(body: Record<string, unknown>, key: string): string {
  const value = body[key]
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new UserError(`Missing "${key}" field.`, 400)
  }
  return value
}

export const FILE_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
