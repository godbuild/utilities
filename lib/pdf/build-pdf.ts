import { promises as fs } from 'node:fs'
import path from 'node:path'
import fontkit from '@pdf-lib/fontkit'
import { PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage, type RGB } from 'pdf-lib'
import mammoth from 'mammoth'
import { parse } from 'node-html-parser'
import { UserError } from '../errors'

const PAGE_WIDTH = 595.28
const PAGE_HEIGHT = 841.89
const MARGIN_X = 58
const MARGIN_TOP = 58
const MARGIN_BOTTOM = 66
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2

const INK: RGB = rgb(0.078, 0.09, 0.106)
const MUTED: RGB = rgb(0.337, 0.361, 0.345)
const RULE: RGB = rgb(0.78, 0.792, 0.76)
const ACCENT: RGB = rgb(1, 0.353, 0.122)
const CODE_BACKGROUND: RGB = rgb(0.937, 0.941, 0.922)

const BODY_SIZE = 10.5

interface FontSet {
  regular: PDFFont
  bold: PDFFont
  italic: PDFFont
  boldItalic: PDFFont
  mono: PDFFont
  monoBold: PDFFont
}

let cachedFontBytes: Record<keyof FontSet, Buffer> | null = null

async function loadFontBytes(): Promise<Record<keyof FontSet, Buffer>> {
  if (cachedFontBytes) return cachedFontBytes
  const directory = path.join(process.cwd(), 'assets', 'fonts')
  const read = (name: string) => fs.readFile(path.join(directory, name))
  cachedFontBytes = {
    regular: await read('LiberationSans-Regular.ttf'),
    bold: await read('LiberationSans-Bold.ttf'),
    italic: await read('LiberationSans-Italic.ttf'),
    boldItalic: await read('LiberationSans-BoldItalic.ttf'),
    mono: await read('LiberationMono-Regular.ttf'),
    monoBold: await read('LiberationMono-Bold.ttf'),
  }
  return cachedFontBytes
}

async function embedFonts(doc: PDFDocument): Promise<FontSet> {
  doc.registerFontkit(fontkit)
  const bytes = await loadFontBytes()
  const embed = (data: Buffer) => doc.embedFont(data, { subset: true })
  return {
    regular: await embed(bytes.regular),
    bold: await embed(bytes.bold),
    italic: await embed(bytes.italic),
    boldItalic: await embed(bytes.boldItalic),
    mono: await embed(bytes.mono),
    monoBold: await embed(bytes.monoBold),
  }
}

interface InlineStyle {
  bold?: boolean
  italic?: boolean
  mono?: boolean
}

interface Run extends InlineStyle {
  text: string
  lineBreak?: boolean
}

type Block =
  | { type: 'heading'; level: number; runs: Run[] }
  | { type: 'paragraph'; runs: Run[] }
  | { type: 'listItem'; marker: string; depth: number; runs: Run[] }
  | { type: 'quote'; runs: Run[] }
  | { type: 'code'; text: string }
  | { type: 'image'; src: string; alt: string }
  | { type: 'rule' }
  | { type: 'tableRow'; cells: string[]; header: boolean }

interface WordToken {
  word: string
  style: InlineStyle
  spaceBefore: boolean
  forceBreak?: boolean
}

const CONTROL_CHARACTERS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g

function sanitizeText(value: string): string {
  return value.replace(CONTROL_CHARACTERS, '')
}

function resolveFont(fonts: FontSet, style: InlineStyle): PDFFont {
  if (style.mono) return style.bold ? fonts.monoBold : fonts.mono
  if (style.bold && style.italic) return fonts.boldItalic
  if (style.bold) return fonts.bold
  if (style.italic) return fonts.italic
  return fonts.regular
}

function fitWord(font: PDFFont, word: string, size: number, maxWidth: number): string[] {
  let safeWord = word
  try {
    if (font.widthOfTextAtSize(safeWord, size) <= maxWidth) return [safeWord]
  } catch {
    safeWord = sanitizeText(safeWord)
  }

  const characters = Array.from(safeWord)
  const chunks: string[] = []
  let current = ''
  for (const character of characters) {
    const candidate = current + character
    let candidateWidth: number
    try {
      candidateWidth = font.widthOfTextAtSize(candidate, size)
    } catch {
      candidateWidth = 0
    }
    if (current && candidateWidth > maxWidth) {
      chunks.push(current)
      current = character
    } else {
      current = candidate
    }
  }
  if (current) chunks.push(current)
  return chunks.length > 0 ? chunks : ['']
}

function tokenizeRuns(runs: Run[]): WordToken[] {
  const tokens: WordToken[] = []
  let pendingSpace = false

  for (const run of runs) {
    const style: InlineStyle = { bold: run.bold, italic: run.italic, mono: run.mono }
    if (run.lineBreak) {
      tokens.push({ word: '', style, spaceBefore: false, forceBreak: true })
      pendingSpace = false
      continue
    }

    const text = sanitizeText(run.text).replace(/\s+/g, ' ')
    if (!text) continue
    if (!text.trim()) {
      pendingSpace = true
      continue
    }

    const leadingSpace = text.startsWith(' ')
    const trailingSpace = text.endsWith(' ')
    const words = text.trim().split(' ')
    words.forEach((word, index) => {
      tokens.push({ word, style, spaceBefore: index === 0 ? pendingSpace || leadingSpace : true })
    })
    pendingSpace = trailingSpace
  }

  return tokens
}

interface DrawRunsOptions {
  size: number
  x: number
  width: number
  color?: RGB
  boldDefault?: boolean
  italicDefault?: boolean
  lineHeightFactor?: number
  spaceBefore?: number
  spaceAfter?: number
  align?: 'left' | 'center'
  leftBar?: { color: RGB; width: number }
  marker?: { text: string; x: number; font: PDFFont; size: number; color: RGB }
}

class PdfWriter {
  doc: PDFDocument
  fonts: FontSet
  pages: PDFPage[] = []
  page!: PDFPage
  cursorY = 0

  constructor(doc: PDFDocument, fonts: FontSet) {
    this.doc = doc
    this.fonts = fonts
    this.addPage()
  }

  addPage() {
    this.page = this.doc.addPage([PAGE_WIDTH, PAGE_HEIGHT])
    this.pages.push(this.page)
    this.cursorY = PAGE_HEIGHT - MARGIN_TOP
  }

  get hasContentOnPage(): boolean {
    return this.cursorY < PAGE_HEIGHT - MARGIN_TOP - 0.5
  }

  ensureSpace(height: number) {
    if (this.cursorY - height < MARGIN_BOTTOM) this.addPage()
  }

  drawTextRuns(runs: Run[], options: DrawRunsOptions) {
    const { size, x, width } = options
    const color = options.color ?? INK
    const lineHeightFactor = options.lineHeightFactor ?? 1.5

    if (options.spaceBefore && this.hasContentOnPage) this.cursorY -= options.spaceBefore

    interface Piece {
      text: string
      font: PDFFont
      width: number
      spaceBefore: boolean
    }

    const tokens = tokenizeRuns(runs)
    const pieces: Piece[] = []

    for (const token of tokens) {
      if (token.forceBreak) {
        pieces.push({ text: '\n', font: this.fonts.regular, width: 0, spaceBefore: false })
        continue
      }
      const font = resolveFont(this.fonts, {
        bold: token.style.bold || options.boldDefault,
        italic: token.style.italic || options.italicDefault,
        mono: token.style.mono,
      })
      const chunks = fitWord(font, token.word, size, width)
      chunks.forEach((chunk, index) => {
        let chunkWidth = 0
        try {
          chunkWidth = font.widthOfTextAtSize(chunk, size)
        } catch {
          chunkWidth = 0
        }
        pieces.push({ text: chunk, font, width: chunkWidth, spaceBefore: index === 0 ? token.spaceBefore : false })
      })
    }

    if (pieces.length === 0 && !runs.some((run) => run.lineBreak)) return

    const spaceWidth = (font: PDFFont) => {
      try {
        return font.widthOfTextAtSize(' ', size)
      } catch {
        return size * 0.28
      }
    }

    const lines: Piece[][] = []
    let currentLine: Piece[] = []
    let currentWidth = 0

    const flush = () => {
      lines.push(currentLine)
      currentLine = []
      currentWidth = 0
    }

    for (const piece of pieces) {
      if (piece.text === '\n') {
        flush()
        continue
      }
      const gap = piece.spaceBefore && currentLine.length > 0 ? spaceWidth(piece.font) : 0
      if (currentLine.length > 0 && currentWidth + gap + piece.width > width + 0.01) flush()
      const appliedGap = piece.spaceBefore && currentLine.length > 0 ? spaceWidth(piece.font) : 0
      currentLine.push({ ...piece, spaceBefore: appliedGap > 0 })
      currentWidth += appliedGap + piece.width
    }
    if (currentLine.length > 0 || lines.length === 0) flush()

    const lineHeight = Math.round(size * lineHeightFactor)

    lines.forEach((line, lineIndex) => {
      this.ensureSpace(lineHeight)
      const lineTop = this.cursorY
      const baseline = lineTop - size * 0.86

      let lineWidth = 0
      line.forEach((piece, index) => {
        if (index > 0 && piece.spaceBefore) lineWidth += spaceWidth(piece.font)
        lineWidth += piece.width
      })

      let cursorX = x
      if (options.align === 'center') cursorX = x + Math.max(0, (width - lineWidth) / 2)

      if (options.leftBar) {
        this.page.drawRectangle({
          x: x - 14,
          y: lineTop - lineHeight,
          width: options.leftBar.width,
          height: lineHeight,
          color: options.leftBar.color,
        })
      }

      if (lineIndex === 0 && options.marker) {
        this.page.drawText(options.marker.text, {
          x: options.marker.x,
          y: baseline,
          size: options.marker.size,
          font: options.marker.font,
          color: options.marker.color,
        })
      }

      line.forEach((piece, index) => {
        if (index > 0 && piece.spaceBefore) cursorX += spaceWidth(piece.font)
        if (piece.text) {
          try {
            this.page.drawText(piece.text, { x: cursorX, y: baseline, size, font: piece.font, color })
          } catch {
            const fallback = sanitizeText(piece.text).replace(/[^\x20-\x7e]/g, '?')
            if (fallback) this.page.drawText(fallback, { x: cursorX, y: baseline, size, font: piece.font, color })
          }
        }
        cursorX += piece.width
      })

      this.cursorY -= lineHeight
    })

    if (options.spaceAfter) this.cursorY -= options.spaceAfter
  }

  drawPreformattedLines(
    lines: string[],
    options: {
      size: number
      lineHeight: number
      x?: number
      width?: number
      spaceBefore?: number
      spaceAfter?: number
      background?: RGB
      paddingX?: number
      font?: PDFFont
      color?: RGB
    },
  ) {
    const x = options.x ?? MARGIN_X
    const width = options.width ?? CONTENT_WIDTH
    const paddingX = options.paddingX ?? 0
    const font = options.font ?? this.fonts.mono
    const color = options.color ?? INK

    if (options.spaceBefore && this.hasContentOnPage) this.cursorY -= options.spaceBefore

    for (const line of lines) {
      this.ensureSpace(options.lineHeight)
      const top = this.cursorY
      if (options.background) {
        this.page.drawRectangle({
          x,
          y: top - options.lineHeight,
          width,
          height: options.lineHeight,
          color: options.background,
        })
      }
      if (line) {
        const safeLine = sanitizeText(line)
        try {
          this.page.drawText(safeLine, {
            x: x + paddingX,
            y: top - options.lineHeight + (options.lineHeight - options.size) / 2 + options.size * 0.12,
            size: options.size,
            font,
            color,
          })
        } catch {
          // Skip lines containing glyphs the embedded font cannot encode.
        }
      }
      this.cursorY -= options.lineHeight
    }

    if (options.spaceAfter) this.cursorY -= options.spaceAfter
  }

  drawHorizontalRule(thickness: number, color: RGB, spaceAfter: number) {
    this.ensureSpace(thickness + spaceAfter + 4)
    this.page.drawLine({
      start: { x: MARGIN_X, y: this.cursorY },
      end: { x: PAGE_WIDTH - MARGIN_X, y: this.cursorY },
      thickness,
      color,
    })
    this.cursorY -= thickness + spaceAfter
  }

  drawFallbackNote(text: string) {
    this.drawTextRuns([{ text, italic: true }], {
      size: 10,
      x: MARGIN_X,
      width: CONTENT_WIDTH,
      color: MUTED,
    })
  }
}

interface WalkNode {
  nodeType: number
  rawText?: string
  tagName?: string
  childNodes?: WalkNode[]
  getAttribute?: (name: string) => string | undefined
}

function tagOf(node: WalkNode): string {
  return (node.tagName ?? '').toLowerCase()
}

function attr(node: WalkNode, name: string): string {
  return node.getAttribute?.(name) ?? ''
}

function collectInline(node: WalkNode, style: InlineStyle, out: Run[]) {
  if (node.nodeType === 3) {
    const text = (node.rawText ?? '').replace(/\u00a0/g, ' ')
    if (text) out.push({ text, ...style })
    return
  }
  if (node.nodeType !== 1) return

  const tag = tagOf(node)
  if (tag === 'br') {
    out.push({ text: '', lineBreak: true, ...style })
    return
  }
  if (tag === 'script' || tag === 'style' || tag === 'ul' || tag === 'ol' || tag === 'table') return

  const next: InlineStyle = { ...style }
  if (tag === 'strong' || tag === 'b') next.bold = true
  if (tag === 'em' || tag === 'i') next.italic = true
  if (tag === 'code' || tag === 'kbd' || tag === 'samp' || tag === 'tt') next.mono = true

  for (const child of node.childNodes ?? []) collectInline(child, next, out)
}

function hasVisibleRuns(runs: Run[]): boolean {
  return runs.some((run) => run.lineBreak || run.text.trim().length > 0)
}

function plainText(node: WalkNode): string {
  if (node.nodeType === 3) return node.rawText ?? ''
  if (node.nodeType !== 1) return ''
  const tag = tagOf(node)
  if (tag === 'br') return '\n'
  if (tag === 'script' || tag === 'style') return ''
  return (node.childNodes ?? []).map(plainText).join('')
}

function findAll(node: WalkNode, tags: Set<string>, out: WalkNode[] = []): WalkNode[] {
  for (const child of node.childNodes ?? []) {
    if (child.nodeType !== 1) continue
    if (tags.has(tagOf(child))) out.push(child)
    findAll(child, tags, out)
  }
  return out
}

function emitInlineContent(nodes: WalkNode[], blocks: Block[], style: InlineStyle = {}) {
  let buffer: Run[] = []
  const flush = () => {
    if (hasVisibleRuns(buffer)) blocks.push({ type: 'paragraph', runs: buffer })
    buffer = []
  }

  for (const node of nodes) {
    if (node.nodeType === 1 && tagOf(node) === 'img') {
      flush()
      const src = attr(node, 'src')
      if (src) blocks.push({ type: 'image', src, alt: attr(node, 'alt') })
      continue
    }
    collectInline(node, style, buffer)
  }
  flush()
}

function processList(list: WalkNode, blocks: Block[], depth: number, ordered: boolean) {
  let index = 0
  for (const item of list.childNodes ?? []) {
    if (item.nodeType !== 1 || tagOf(item) !== 'li') continue
    index++

    const runs: Run[] = []
    const nestedLists: WalkNode[] = []

    for (const child of item.childNodes ?? []) {
      if (child.nodeType === 1 && (tagOf(child) === 'ul' || tagOf(child) === 'ol')) {
        nestedLists.push(child)
        continue
      }
      if (child.nodeType === 1 && tagOf(child) === 'p') {
        for (const grandchild of child.childNodes ?? []) collectInline(grandchild, {}, runs)
        runs.push({ text: '', lineBreak: true })
        continue
      }
      collectInline(child, {}, runs)
    }

    while (runs.length > 0 && runs[runs.length - 1].lineBreak) runs.pop()

    if (hasVisibleRuns(runs)) {
      const marker = ordered ? `${index}.` : depth === 0 ? '•' : '–'
      blocks.push({ type: 'listItem', marker, depth, runs })
    }

    for (const nested of nestedLists) {
      processList(nested, blocks, depth + 1, tagOf(nested) === 'ol')
    }
  }
}

function processTable(table: WalkNode, blocks: Block[]) {
  const rows = findAll(table, new Set(['tr']))
  for (const row of rows) {
    const cellNodes = (row.childNodes ?? []).filter(
      (child) => child.nodeType === 1 && (tagOf(child) === 'td' || tagOf(child) === 'th'),
    )
    if (cellNodes.length === 0) continue
    const cells = cellNodes.map((cell) => plainText(cell).replace(/\s+/g, ' ').trim())
    if (cells.every((cell) => cell.length === 0)) continue
    blocks.push({
      type: 'tableRow',
      cells,
      header: cellNodes.every((cell) => tagOf(cell) === 'th'),
    })
  }
}

const CONTAINER_TAGS = new Set(['div', 'section', 'article', 'main', 'header', 'footer', 'figure', 'figcaption'])

function visitContainer(container: WalkNode, blocks: Block[]) {
  let inlineBuffer: Run[] = []
  const flushInline = () => {
    if (hasVisibleRuns(inlineBuffer)) blocks.push({ type: 'paragraph', runs: inlineBuffer })
    inlineBuffer = []
  }

  for (const child of container.childNodes ?? []) {
    if (child.nodeType === 3) {
      collectInline(child, {}, inlineBuffer)
      continue
    }
    if (child.nodeType !== 1) continue

    const tag = tagOf(child)

    if (/^h[1-6]$/.test(tag)) {
      flushInline()
      const runs: Run[] = []
      for (const grandchild of child.childNodes ?? []) collectInline(grandchild, { bold: true }, runs)
      if (hasVisibleRuns(runs)) blocks.push({ type: 'heading', level: Number(tag[1]), runs })
      continue
    }

    if (tag === 'p') {
      flushInline()
      emitInlineContent(child.childNodes ?? [], blocks)
      continue
    }

    if (tag === 'ul' || tag === 'ol') {
      flushInline()
      processList(child, blocks, 0, tag === 'ol')
      continue
    }

    if (tag === 'blockquote') {
      flushInline()
      const runs: Run[] = []
      for (const grandchild of child.childNodes ?? []) collectInline(grandchild, {}, runs)
      if (hasVisibleRuns(runs)) blocks.push({ type: 'quote', runs })
      continue
    }

    if (tag === 'pre') {
      flushInline()
      const text = plainText(child).replace(/\s+$/, '')
      if (text.trim()) blocks.push({ type: 'code', text })
      continue
    }

    if (tag === 'table') {
      flushInline()
      processTable(child, blocks)
      continue
    }

    if (tag === 'img') {
      flushInline()
      const src = attr(child, 'src')
      if (src) blocks.push({ type: 'image', src, alt: attr(child, 'alt') })
      continue
    }

    if (tag === 'hr') {
      flushInline()
      blocks.push({ type: 'rule' })
      continue
    }

    if (CONTAINER_TAGS.has(tag)) {
      flushInline()
      visitContainer(child, blocks)
      continue
    }

    collectInline(child, {}, inlineBuffer)
  }

  flushInline()
}

function htmlToBlocks(html: string): Block[] {
  const root = parse(html) as unknown as WalkNode
  const blocks: Block[] = []
  visitContainer(root, blocks)
  return blocks
}

const HEADING_STYLES: Record<number, { size: number; before: number; after: number }> = {
  1: { size: 22, before: 10, after: 8 },
  2: { size: 18, before: 16, after: 6 },
  3: { size: 15, before: 14, after: 5 },
  4: { size: 13, before: 12, after: 4 },
  5: { size: 12, before: 10, after: 4 },
  6: { size: 11, before: 10, after: 4 },
}

function wrapCodeLines(text: string, font: PDFFont, size: number, width: number): string[] {
  const characterWidth = font.widthOfTextAtSize('M', size)
  const maxChars = Math.max(16, Math.floor((width - 14) / characterWidth))
  const output: string[] = []

  for (const rawLine of text.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n')) {
    if (rawLine.length === 0) {
      output.push('')
      continue
    }
    let remaining = rawLine
    while (remaining.length > maxChars) {
      output.push(remaining.slice(0, maxChars))
      remaining = remaining.slice(maxChars)
    }
    output.push(remaining)
  }

  return output
}

async function renderImageBlock(writer: PdfWriter, block: Extract<Block, { type: 'image' }>) {
  const match = /^data:image\/(png|jpe?g);base64,([\s\S]+)$/i.exec(block.src)
  let image: PDFImage | null = null

  if (match) {
    try {
      const bytes = Buffer.from(match[2], 'base64')
      image = /^png$/i.test(match[1]) ? await writer.doc.embedPng(bytes) : await writer.doc.embedJpg(bytes)
    } catch {
      image = null
    }
  }

  if (!image) {
    const label = block.alt ? `[Image: ${block.alt}]` : '[Image could not be embedded]'
    writer.drawTextRuns([{ text: label, italic: true }], {
      size: 9.5,
      x: MARGIN_X,
      width: CONTENT_WIDTH,
      color: MUTED,
      spaceBefore: 4,
      spaceAfter: 8,
    })
    return
  }

  const maxWidth = CONTENT_WIDTH * 0.84
  const maxHeight = 330
  const scale = Math.min(maxWidth / image.width, maxHeight / image.height, 1)
  const drawWidth = image.width * scale
  const drawHeight = image.height * scale

  writer.ensureSpace(drawHeight + 18)
  const x = MARGIN_X + (CONTENT_WIDTH - drawWidth) / 2
  const y = writer.cursorY - drawHeight
  writer.page.drawImage(image, { x, y, width: drawWidth, height: drawHeight })
  writer.cursorY = y - 16
}

async function renderBlocks(writer: PdfWriter, blocks: Block[]) {
  for (const block of blocks) {
    switch (block.type) {
      case 'heading': {
        const style = HEADING_STYLES[block.level] ?? HEADING_STYLES[3]
        writer.drawTextRuns(block.runs, {
          size: style.size,
          x: MARGIN_X,
          width: CONTENT_WIDTH,
          boldDefault: true,
          lineHeightFactor: 1.24,
          spaceBefore: style.before,
          spaceAfter: style.after,
        })
        break
      }
      case 'paragraph': {
        writer.drawTextRuns(block.runs, {
          size: BODY_SIZE,
          x: MARGIN_X,
          width: CONTENT_WIDTH,
          lineHeightFactor: 1.5,
          spaceAfter: 8,
        })
        break
      }
      case 'listItem': {
        const indent = 8 + block.depth * 20
        writer.drawTextRuns(block.runs, {
          size: BODY_SIZE,
          x: MARGIN_X + indent + 16,
          width: CONTENT_WIDTH - indent - 16,
          lineHeightFactor: 1.45,
          spaceAfter: 3,
          marker: {
            text: block.marker,
            x: MARGIN_X + indent,
            font: writer.fonts.regular,
            size: BODY_SIZE,
            color: INK,
          },
        })
        break
      }
      case 'quote': {
        writer.drawTextRuns(block.runs, {
          size: BODY_SIZE,
          x: MARGIN_X + 16,
          width: CONTENT_WIDTH - 16,
          italicDefault: true,
          color: MUTED,
          lineHeightFactor: 1.5,
          spaceBefore: 4,
          spaceAfter: 10,
          leftBar: { color: ACCENT, width: 2 },
        })
        break
      }
      case 'code': {
        const lines = wrapCodeLines(block.text, writer.fonts.mono, 9, CONTENT_WIDTH)
        writer.drawPreformattedLines(lines, {
          size: 9,
          lineHeight: 13.5,
          background: CODE_BACKGROUND,
          paddingX: 7,
          spaceBefore: 4,
          spaceAfter: 10,
        })
        break
      }
      case 'tableRow': {
        const text = block.cells.join('   |   ')
        writer.drawTextRuns([{ text, mono: true, bold: block.header }], {
          size: 9,
          x: MARGIN_X,
          width: CONTENT_WIDTH,
          lineHeightFactor: 1.45,
          spaceBefore: 2,
          spaceAfter: 3,
        })
        writer.drawHorizontalRule(0.5, RULE, 5)
        break
      }
      case 'image': {
        await renderImageBlock(writer, block)
        break
      }
      case 'rule': {
        writer.cursorY -= 6
        writer.drawHorizontalRule(0.75, RULE, 10)
        break
      }
    }
  }
}

function drawFooters(writer: PdfWriter) {
  const total = writer.pages.length
  writer.pages.forEach((page, index) => {
    page.drawLine({
      start: { x: MARGIN_X, y: 42 },
      end: { x: PAGE_WIDTH - MARGIN_X, y: 42 },
      thickness: 0.5,
      color: RULE,
    })
    page.drawText('UTILITIES', {
      x: MARGIN_X,
      y: 29,
      size: 7.5,
      font: writer.fonts.mono,
      color: MUTED,
    })
    const label = `${index + 1} / ${total}`
    const labelWidth = writer.fonts.mono.widthOfTextAtSize(label, 7.5)
    page.drawText(label, {
      x: PAGE_WIDTH - MARGIN_X - labelWidth,
      y: 29,
      size: 7.5,
      font: writer.fonts.mono,
      color: MUTED,
    })
  })
}

export interface BuiltPdf {
  buffer: Buffer
  pages: number
}

async function createDocument(title: string): Promise<PDFDocument> {
  const doc = await PDFDocument.create()
  doc.setTitle(title)
  doc.setCreator('UTILITIES')
  doc.setProducer('UTILITIES — temporary workbench')
  doc.setCreationDate(new Date())
  doc.setModificationDate(new Date())
  return doc
}

export async function buildPdfFromDocx(docxBuffer: Buffer, title: string): Promise<BuiltPdf> {
  let html = ''
  try {
    const result = await mammoth.convertToHtml({ buffer: docxBuffer })
    html = result.value
  } catch (error) {
    console.error('[utilities] mammoth failed:', error)
    throw new UserError('That .docx file could not be read. Make sure it is a valid Word document.', 422)
  }

  const doc = await createDocument(title)
  const fonts = await embedFonts(doc)
  const writer = new PdfWriter(doc, fonts)
  const blocks = htmlToBlocks(html)
  await renderBlocks(writer, blocks)

  if (!writer.hasContentOnPage) writer.drawFallbackNote('(This document has no readable content.)')

  drawFooters(writer)
  const bytes = await doc.save()
  return { buffer: Buffer.from(bytes), pages: doc.getPageCount() }
}

function wrapPlainTextForPage(text: string, font: PDFFont, size: number, width: number): string[] {
  const characterWidth = font.widthOfTextAtSize('M', size)
  const maxChars = Math.max(24, Math.floor((width - 2) / characterWidth))
  const output: string[] = []

  for (const rawLine of text.replace(/\r\n?/g, '\n').split('\n')) {
    const expanded = rawLine.replace(/\t/g, '    ').replace(/\s+$/, '')
    if (expanded.length <= maxChars) {
      output.push(expanded)
      continue
    }

    const leadingIndent = (/^\s*/.exec(expanded)?.[0] ?? '').slice(0, 8)
    let remaining = expanded
    let firstLine = true

    while (remaining.length > maxChars - (firstLine ? 0 : leadingIndent.length)) {
      const budget = maxChars - (firstLine ? 0 : leadingIndent.length)
      const windowText = remaining.slice(0, budget)
      let breakAt = windowText.lastIndexOf(' ')
      if (breakAt < budget * 0.5) breakAt = budget
      output.push((firstLine ? '' : leadingIndent) + remaining.slice(0, breakAt).trimEnd())
      remaining = remaining.slice(breakAt).replace(/^ +/, '')
      firstLine = false
    }
    output.push((firstLine ? '' : leadingIndent) + remaining)
  }

  return output
}

export async function buildPdfFromText(text: string, title: string): Promise<BuiltPdf> {
  const doc = await createDocument(title)
  const fonts = await embedFonts(doc)
  const writer = new PdfWriter(doc, fonts)

  const cleaned = sanitizeText(text.replace(/^\ufeff/, ''))

  writer.drawTextRuns([{ text: title }], {
    size: 14,
    x: MARGIN_X,
    width: CONTENT_WIDTH,
    boldDefault: true,
    lineHeightFactor: 1.35,
    spaceAfter: 6,
  })
  writer.drawHorizontalRule(0.75, RULE, 12)

  const lines = wrapPlainTextForPage(cleaned, fonts.mono, 9.5, CONTENT_WIDTH)
  const hasVisibleText = cleaned.trim().length > 0
  if (hasVisibleText) {
    writer.drawPreformattedLines(lines, {
      size: 9.5,
      lineHeight: 14,
      font: fonts.mono,
      color: INK,
    })
  } else {
    writer.drawFallbackNote('(This text file is empty.)')
  }

  drawFooters(writer)
  const bytes = await doc.save()
  return { buffer: Buffer.from(bytes), pages: doc.getPageCount() }
}
