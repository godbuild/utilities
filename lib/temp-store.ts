import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { ResultFileInfo } from './types'

export type StoredKind = 'image' | 'video' | 'document' | 'pdf' | 'cutout' | 'gif' | 'alpha'

export interface StoredFile {
  id: string
  name: string
  mime: string
  size: number
  kind: StoredKind
  createdAt: number
  expiresAt: number
  ref?: string
}

export const TEMP_TTL_MINUTES = 30
const TTL_MS = TEMP_TTL_MINUTES * 60 * 1000
const VAULT_DIR = path.join(os.tmpdir(), 'utilities-vault')
const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

const SWEEP_INTERVAL_MS = 60 * 1000
let sweepInFlight: Promise<void> | null = null
let lastSweepAt = 0

function binPath(id: string) {
  return path.join(VAULT_DIR, `${id}.bin`)
}

function metaPath(id: string) {
  return path.join(VAULT_DIR, `${id}.json`)
}

async function ensureVault() {
  await fs.mkdir(VAULT_DIR, { recursive: true })
}

async function removePair(id: string) {
  await Promise.all([fs.rm(binPath(id), { force: true }), fs.rm(metaPath(id), { force: true })])
}

export function sweepExpired(force = false): Promise<void> {
  if (sweepInFlight) return sweepInFlight
  if (!force && Date.now() - lastSweepAt < SWEEP_INTERVAL_MS) return Promise.resolve()

  sweepInFlight = (async () => {
    try {
      const entries = await fs.readdir(VAULT_DIR)
      const now = Date.now()
      await Promise.all(
        entries
          .filter((entry) => entry.endsWith('.json'))
          .map(async (entry) => {
            const fullPath = path.join(VAULT_DIR, entry)
            try {
              const meta = JSON.parse(await fs.readFile(fullPath, 'utf8')) as StoredFile
              if (meta.expiresAt <= now) await removePair(meta.id)
            } catch {
              // Ignore malformed or concurrently removed entries.
            }
          }),
      )
    } catch {
      // Vault does not exist yet.
    } finally {
      lastSweepAt = Date.now()
      sweepInFlight = null
    }
  })()

  return sweepInFlight
}

export async function saveFile(input: {
  buffer: Buffer
  name: string
  mime: string
  kind: StoredKind
  ref?: string
  ttlMs?: number
}): Promise<StoredFile> {
  await ensureVault()
  await sweepExpired()

  const now = Date.now()
  const meta: StoredFile = {
    id: randomUUID(),
    name: input.name,
    mime: input.mime,
    size: input.buffer.length,
    kind: input.kind,
    createdAt: now,
    expiresAt: now + (input.ttlMs ?? TTL_MS),
    ...(input.ref ? { ref: input.ref } : {}),
  }

  const temporaryPath = `${binPath(meta.id)}.${process.pid}.tmp`
  await fs.writeFile(temporaryPath, input.buffer)
  await fs.rename(temporaryPath, binPath(meta.id))
  await fs.writeFile(metaPath(meta.id), JSON.stringify(meta))
  return meta
}

export async function getStoredMeta(id: string): Promise<StoredFile | null> {
  if (!ID_PATTERN.test(id)) return null
  try {
    const meta = JSON.parse(await fs.readFile(metaPath(id), 'utf8')) as StoredFile
    if (!meta || meta.id !== id) return null
    if (meta.expiresAt <= Date.now()) {
      await removePair(id)
      return null
    }
    return meta
  } catch {
    return null
  }
}

export async function readStoredFile(id: string): Promise<{ meta: StoredFile; buffer: Buffer } | null> {
  const meta = await getStoredMeta(id)
  if (!meta) return null
  try {
    const buffer = await fs.readFile(binPath(id))
    return { meta, buffer }
  } catch {
    return null
  }
}

export async function findStoredByRef(kind: StoredKind, ref: string): Promise<StoredFile | null> {
  try {
    const entries = await fs.readdir(VAULT_DIR)
    const now = Date.now()
    const matches: StoredFile[] = []
    for (const entry of entries) {
      if (!entry.endsWith('.json')) continue
      try {
        const meta = JSON.parse(await fs.readFile(path.join(VAULT_DIR, entry), 'utf8')) as StoredFile
        if (meta.kind === kind && meta.ref === ref) {
          if (meta.expiresAt <= now) await removePair(meta.id)
          else matches.push(meta)
        }
      } catch {
        // Ignore malformed entries.
      }
    }
    matches.sort((a, b) => b.createdAt - a.createdAt)
    return matches[0] ?? null
  } catch {
    return null
  }
}

export async function deleteFile(id: string): Promise<void> {
  if (!ID_PATTERN.test(id)) return
  await removePair(id)
}

export function toResultFile(meta: Pick<StoredFile, 'id' | 'name' | 'size' | 'mime'>): ResultFileInfo {
  return {
    id: meta.id,
    name: meta.name,
    size: meta.size,
    mime: meta.mime,
    url: `/api/files/${meta.id}`,
    downloadUrl: `/api/files/${meta.id}?download=1`,
  }
}
