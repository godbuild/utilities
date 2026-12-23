import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline as streamPipeline } from 'node:stream/promises'
import * as ort from 'onnxruntime-node'
import sharp from 'sharp'
import { UserError } from './errors'

const MODEL_INPUT_SIZE = 1024
const MODEL_FILENAME = 'rmbg-1.4-fp16.onnx'
const MODEL_URL = 'https://huggingface.co/briaai/RMBG-1.4/resolve/main/onnx/model_fp16.onnx'
const MAX_OUTPUT_SIDE = 2400
const MAX_INPUT_PIXELS = 36_000_000

interface CutoutState {
  sessionPromise: Promise<ort.InferenceSession> | null
  queue: Promise<unknown>
}

const globalStore = globalThis as unknown as { __utilitiesCutoutState?: CutoutState }

function getState(): CutoutState {
  if (!globalStore.__utilitiesCutoutState) {
    globalStore.__utilitiesCutoutState = { sessionPromise: null, queue: Promise.resolve() }
  }
  return globalStore.__utilitiesCutoutState
}

function candidateModelDirs(): string[] {
  const dirs = [path.join(process.cwd(), '.cache', 'models')]
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    dirs.push(path.join(os.tmpdir(), 'utilities-cache', 'models'))
  } else {
    dirs.push(path.join(os.tmpdir(), 'utilities-cache', 'models'))
  }
  return dirs
}

async function fileExists(target: string): Promise<boolean> {
  try {
    const stat = await fs.stat(target)
    return stat.isFile() && stat.size > 1_000_000
  } catch {
    return false
  }
}

async function downloadModel(target: string): Promise<void> {
  console.log('[utilities] downloading segmentation model (~88 MB)...')
  const response = await fetch(MODEL_URL, { redirect: 'follow' })
  if (!response.ok || !response.body) {
    throw new Error(`Model download failed with status ${response.status}`)
  }
  const temporary = `${target}.${process.pid}.part`
  await fs.mkdir(path.dirname(target), { recursive: true })
  const nodeStream = Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0])
  await streamPipeline(nodeStream, (await import('node:fs')).createWriteStream(temporary))
  await fs.rename(temporary, target)
  console.log('[utilities] segmentation model ready')
}

async function resolveModelPath(): Promise<string> {
  for (const dir of candidateModelDirs()) {
    const target = path.join(dir, MODEL_FILENAME)
    if (await fileExists(target)) return target
  }

  for (const dir of candidateModelDirs()) {
    try {
      await fs.mkdir(dir, { recursive: true })
      const target = path.join(dir, MODEL_FILENAME)
      await downloadModel(target)
      return target
    } catch (error) {
      console.error('[utilities] model setup failed in', dir, error)
    }
  }

  throw new UserError('The cutout model could not be loaded. Please try again in a moment.', 503)
}

function getSession(): Promise<ort.InferenceSession> {
  const state = getState()
  if (!state.sessionPromise) {
    state.sessionPromise = (async () => {
      const modelPath = await resolveModelPath()
      return ort.InferenceSession.create(modelPath)
    })().catch((error) => {
      state.sessionPromise = null
      throw error
    })
  }
  return state.sessionPromise
}

function runSerialized<T>(task: () => Promise<T>): Promise<T> {
  const state = getState()
  const result = state.queue.then(task, task)
  state.queue = result.then(
    () => undefined,
    () => undefined,
  )
  return result
}

export interface CutoutResult {
  png: Buffer
  width: number
  height: number
}

function normalizeBackground(background: string): string | 'transparent' {
  if (background === 'transparent') return 'transparent'
  if (/^#[0-9a-fA-F]{6}$/.test(background)) return background.toLowerCase()
  return '#ffffff'
}

export async function createCutout(inputBuffer: Buffer): Promise<CutoutResult> {
  const source = sharp(inputBuffer, { failOn: 'error' })
  const sourceMeta = await source.metadata().catch(() => null)
  if (!sourceMeta || !sourceMeta.width || !sourceMeta.height) {
    throw new UserError('That image could not be decoded.', 422)
  }
  if (sourceMeta.width * sourceMeta.height > MAX_INPUT_PIXELS) {
    throw new UserError('That image is too large to cut out. Use one under 36 megapixels.', 413)
  }

  const normalized = await sharp(inputBuffer)
    .rotate()
    .flatten({ background: '#ffffff' })
    .resize({ width: MAX_OUTPUT_SIDE, height: MAX_OUTPUT_SIDE, fit: 'inside', withoutEnlargement: true })
    .removeAlpha()
    .png({ compressionLevel: 1 })
    .toBuffer({ resolveWithObject: true })

  const width = normalized.info.width
  const height = normalized.info.height

  const { data: rgb } = await sharp(normalized.data)
    .resize(MODEL_INPUT_SIZE, MODEL_INPUT_SIZE, { fit: 'fill' })
    .raw()
    .toBuffer({ resolveWithObject: true })

  const plane = MODEL_INPUT_SIZE * MODEL_INPUT_SIZE
  const tensorData = new Float32Array(3 * plane)
  for (let i = 0; i < plane; i++) {
    tensorData[i] = rgb[i * 3] / 255 - 0.5
    tensorData[plane + i] = rgb[i * 3 + 1] / 255 - 0.5
    tensorData[2 * plane + i] = rgb[i * 3 + 2] / 255 - 0.5
  }

  const alphaMask = await runSerialized(async () => {
    const session = await getSession()
    const startedAt = Date.now()
    const outputs = await session.run({
      input: new ort.Tensor('float32', tensorData, [1, 3, MODEL_INPUT_SIZE, MODEL_INPUT_SIZE]),
    })
    console.log('[utilities] cutout inference finished in', Date.now() - startedAt, 'ms')
    const output = outputs[session.outputNames[0]]
    const logits = output.data as Float32Array
    let minimum = Infinity
    let maximum = -Infinity
    for (let i = 0; i < logits.length; i++) {
      const value = logits[i]
      if (value < minimum) minimum = value
      if (value > maximum) maximum = value
    }
    const range = maximum - minimum || 1
    const mask = Buffer.alloc(plane)
    for (let i = 0; i < plane; i++) {
      mask[i] = Math.round(((logits[i] - minimum) / range) * 255)
    }
    return mask
  })

  const alpha = await sharp(alphaMask, { raw: { width: MODEL_INPUT_SIZE, height: MODEL_INPUT_SIZE, channels: 1 } })
    .resize(width, height, { fit: 'fill' })
    .toColourspace('b-w')
    .raw()
    .toBuffer()

  const original = await sharp(normalized.data).raw().toBuffer()

  const rgba = Buffer.alloc(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    rgba[i * 4] = original[i * 3]
    rgba[i * 4 + 1] = original[i * 3 + 1]
    rgba[i * 4 + 2] = original[i * 3 + 2]
    rgba[i * 4 + 3] = alpha[i]
  }

  const png = await sharp(rgba, { raw: { width, height, channels: 4 } }).png({ compressionLevel: 6 }).toBuffer()
  return { png, width, height }
}

export async function applyCutoutBackground(cutoutPng: Buffer, background: string): Promise<Buffer> {
  const color = normalizeBackground(background)
  if (color === 'transparent') return cutoutPng
  return sharp(cutoutPng).flatten({ background: color }).png({ compressionLevel: 6 }).toBuffer()
}
