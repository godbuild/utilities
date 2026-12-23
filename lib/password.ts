import type { StrengthLevel } from './types'

export type PasswordPreset = StrengthLevel

const LOWER = 'abcdefghijklmnopqrstuvwxyz'
const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const DIGITS = '0123456789'
const SYMBOLS = '!@#$%^&*()-_=+[]{};:,.?/'

const WEAK_BITS = 40
const STRONG_BITS = 80
const OFFLINE_GUESSES_PER_SECOND = 1e12

export const PASSWORD_PRESETS: Record<
  PasswordPreset,
  { level: StrengthLevel; title: string; length: number; sets: string[]; summary: string }
> = {
  weak: {
    level: 'weak',
    title: 'Weak',
    length: 6,
    sets: [LOWER],
    summary: '6 chars · lowercase',
  },
  medium: {
    level: 'medium',
    title: 'Medium',
    length: 12,
    sets: [LOWER, UPPER, DIGITS],
    summary: '12 chars · mixed',
  },
  strong: {
    level: 'strong',
    title: 'Strong',
    length: 18,
    sets: [LOWER, UPPER, DIGITS, SYMBOLS],
    summary: '18 chars · all symbols',
  },
}

export const PASSWORD_WEIGHTS: StrengthLevel[] = ['weak', 'medium', 'strong']

const COMMON_PASSWORDS = new Set([
  '123456', 'password', '12345678', 'qwerty', '123456789', '12345', '1234', '111111', '1234567',
  'dragon', '123123', 'baseball', 'abc123', 'football', 'monkey', 'letmein', 'shadow', 'master',
  '666666', 'qwertyuiop', '123321', 'mustang', '1234567890', 'michael', '654321', 'superman',
  '1qaz2wsx', '7777777', '121212', '000000', 'qazwsx', '123qwe', 'killer', 'trustno1', 'jordan',
  'jennifer', 'zxcvbnm', 'asdfgh', 'hunter', 'buster', 'soccer', 'harley', 'batman', 'andrew',
  'tigger', 'sunshine', 'iloveyou', '2000', 'charlie', 'robert', 'thomas', 'hockey', 'ranger',
  'daniel', 'starwars', 'klaster', '112233', 'george', 'computer', 'michelle', 'jessica', 'pepper',
  '1111', 'zxcvbn', '555555', '11111111', '131313', 'freedom', '777777', 'pass', 'maggie',
  '159753', 'aaaaaa', 'ginger', 'princess', 'joshua', 'cheese', 'amanda', 'summer', 'love',
  'ashley', '696969', 'nicole', 'chelsea', 'biteme', 'matthew', 'access', 'yankees', '987654321',
  'dallas', 'austin', 'thunder', 'taylor', 'matrix', 'william', 'corvette', 'hello', 'martin',
  'heather', 'secret', 'merlin', 'diamond', '1234qwer', 'gfhjkm', 'hammer', 'silver', '222222',
  '88888888', 'anthony', 'justin', 'test', 'bailey', 'q1w2e3r4t5', 'patrick', 'internet', 'scooter',
  'orange', '11111', 'golfer', 'cookie', 'richard', 'samantha', 'bigdog', 'guitar', 'welcome',
  'admin', 'login', 'passw0rd', 'changeme', 'qwerty123', 'letmein123', 'welcome1', 'monkey123',
  'football1', 'baseball1', 'password1', 'password123', 'admin123', 'root', 'toor',
])

const KEYBOARD_RUNS = ['qwerty', 'asdfgh', 'zxcvbn', 'qazwsx', '1qaz2wsx', 'qweasd', 'poiuyt']

interface StrengthCheck {
  id: 'length8' | 'length12' | 'case' | 'digit' | 'symbol' | 'pattern'
  label: string
  pass: boolean
}

export interface StrengthResult {
  level: StrengthLevel | null
  bits: number
  crackTime: string
  checks: StrengthCheck[]
  note: string | null
}

export interface GeneratedPassword {
  password: string
  bits: number
  preset: PasswordPreset
  length: number
  poolSize: number
}

function secureRandomInt(maxExclusive: number): number {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0 || maxExclusive > 0x100000000) {
    throw new RangeError('Invalid random range')
  }
  const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive
  const bucket = new Uint32Array(1)
  for (;;) {
    crypto.getRandomValues(bucket)
    if (bucket[0] < limit) return bucket[0] % maxExclusive
  }
}

function pickCharacter(chars: string): string {
  return chars[secureRandomInt(chars.length)]
}

function secureShuffle(chars: string[]): string[] {
  for (let i = chars.length - 1; i > 0; i--) {
    const j = secureRandomInt(i + 1)
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }
  return chars
}

export function generatePassword(preset: PasswordPreset): GeneratedPassword {
  const config = PASSWORD_PRESETS[preset]
  const pool = config.sets.join('')
  const chars = config.sets.map((set) => pickCharacter(set))

  while (chars.length < config.length) chars.push(pickCharacter(pool))

  const password = secureShuffle(chars).join('')
  const bits = Math.round(config.length * Math.log2(pool.length))

  return { password, bits, preset, length: config.length, poolSize: pool.length }
}

function leetNormalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[@4]/g, 'a')
    .replace(/8/g, 'b')
    .replace(/3/g, 'e')
    .replace(/1/g, 'i')
    .replace(/0/g, 'o')
    .replace(/[$5]/g, 's')
    .replace(/7/g, 't')
    .replace(/\+/g, 't')
}

function isCommonPassword(password: string): boolean {
  const candidates = new Set<string>()
  const raw = password.toLowerCase()
  const stripped = raw.replace(/[^a-z0-9]/g, '')
  const leet = leetNormalize(raw)
  const leetStripped = leet.replace(/[^a-z0-9]/g, '')

  for (const value of [raw, stripped, leet, leetStripped]) {
    if (value && COMMON_PASSWORDS.has(value)) return true
  }

  const alphaOnly = stripped.replace(/[^a-z]/g, '')
  if (alphaOnly.length >= 4 && COMMON_PASSWORDS.has(alphaOnly)) return true

  const leetAlphaOnly = leetStripped.replace(/[^a-z]/g, '')
  if (leetAlphaOnly.length >= 4 && COMMON_PASSWORDS.has(leetAlphaOnly)) return true

  for (const run of KEYBOARD_RUNS) {
    if (stripped.includes(run) || leetStripped.includes(run)) return true
  }

  return false
}

function findRepeatedPeriod(password: string): number | null {
  const length = password.length
  if (length < 2) return null
  for (let period = 1; period <= Math.floor(length / 2); period++) {
    if (length % period !== 0) continue
    const block = password.slice(0, period)
    let repeated = true
    for (let i = period; i < length; i += period) {
      if (password.slice(i, i + period) !== block) {
        repeated = false
        break
      }
    }
    if (repeated) return period
  }
  return null
}

function hasSequentialRun(password: string): boolean {
  if (password.length < 4) return false
  const lower = password.toLowerCase()
  let ascending = 1
  let descending = 1
  for (let i = 1; i < lower.length; i++) {
    const delta = lower.charCodeAt(i) - lower.charCodeAt(i - 1)
    ascending = delta === 1 ? ascending + 1 : 1
    descending = delta === -1 ? descending + 1 : 1
    if (ascending >= 4 || descending >= 4) return true
  }
  return false
}

function characterPoolSize(password: string): number {
  let pool = 0
  if (/[a-z]/.test(password)) pool += 26
  if (/[A-Z]/.test(password)) pool += 26
  if (/\d/.test(password)) pool += 10
  if (/[^A-Za-z0-9\s]/.test(password)) pool += 28
  if (/\s/.test(password)) pool += 1
  if (/[^\x00-\x7f]/.test(password)) pool += 100
  return pool
}

export function formatCrackTime(bits: number): string {
  if (bits <= 0) return 'instantly'
  const seconds = Math.pow(2, bits - 1) / OFFLINE_GUESSES_PER_SECOND
  if (seconds < 1) return 'instantly'
  if (seconds < 60) return `${Math.round(seconds)} sec`
  const minutes = seconds / 60
  if (minutes < 60) return `${Math.round(minutes)} min`
  const hours = minutes / 60
  if (hours < 24) return `${Math.round(hours)} hr`
  const days = hours / 24
  if (days < 31) return `${Math.round(days)} days`
  const months = days / 30.44
  if (months < 12) return `${Math.round(months)} months`
  const years = days / 365.25
  if (years < 1000) return `${Math.round(years)} years`
  if (years < 1e6) return `${Math.round(years / 1000)}k years`
  if (years < 1e9) return `${Math.round(years / 1e6)}M years`
  return '> 1 billion years'
}

export function classifyPassword(password: string): StrengthResult {
  const length = password.length
  const repeatedPeriod = findRepeatedPeriod(password)
  const sequential = hasSequentialRun(password)
  const common = length > 0 && isCommonPassword(password)
  const pool = characterPoolSize(password)

  let bits = length > 0 && pool > 0 ? length * Math.log2(pool) : 0
  if (repeatedPeriod !== null && pool > 0) bits = repeatedPeriod * Math.log2(pool)
  if (sequential) bits -= 14
  if (common) bits = Math.min(bits, 10)
  bits = Math.max(0, Math.round(bits))

  let level: StrengthLevel | null = null
  if (length > 0) {
    level = bits >= STRONG_BITS ? 'strong' : bits >= WEAK_BITS ? 'medium' : 'weak'
  }

  const checks: StrengthCheck[] = [
    { id: 'length8', label: 'At least 8 characters', pass: length >= 8 },
    { id: 'length12', label: 'At least 12 characters', pass: length >= 12 },
    { id: 'case', label: 'Upper and lower case', pass: /[a-z]/.test(password) && /[A-Z]/.test(password) },
    { id: 'digit', label: 'At least one number', pass: /\d/.test(password) },
    { id: 'symbol', label: 'At least one symbol', pass: /[^A-Za-z0-9\s]/.test(password) },
    {
      id: 'pattern',
      label: 'No common word or pattern',
      pass: length > 0 && !common && !sequential && repeatedPeriod === null,
    },
  ]

  let note: string | null = null
  if (common) note = 'Contains a very common password or keyboard run.'
  else if (repeatedPeriod !== null) note = 'Repeated characters or blocks make it easy to guess.'
  else if (sequential) note = 'Sequential characters make it easy to guess.'

  return { level, bits, crackTime: formatCrackTime(bits), checks, note }
}
