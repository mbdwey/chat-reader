export type ChatMessage = {
  id: string
  timestamp: Date
  sender: string
  body: string
  isSystem?: boolean
}

export type ExportFormat = 'android' | 'ios'

export type ParseResult = {
  messages: ChatMessage[]
  /** Detected once per import; null when no line looks like a message. */
  format: ExportFormat | null
  unparsedLineCount: number
}

const DATE = String.raw`(\d{1,2}\/\d{1,2}\/\d{2,4})`
const TIME = String.raw`(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]m)?)`

// Android: "24/02/2016, 12:43 pm - Sender: body"
const ANDROID_HEADER = new RegExp(`^${DATE},\\s*${TIME}\\s-\\s(.*)$`, 'i')
// iOS: "[16/11/2025, 11:06:23 AM] Sender: body"
const IOS_HEADER = new RegExp(`^\\[${DATE},\\s*${TIME}\\]\\s?(.*)$`, 'i')

const SENDER_AND_BODY = /^([^:]+):(?:\s(.*))?$/

// Invisible direction marks / BOM that WhatsApp puts before "[" and attachments.
const LEADING_MARKS = /^[\u200e\u200f\u202a-\u202e\ufeff]+/

/**
 * Decide the export format once per file. A real export starts with a message
 * header, so the first line that looks like one settles it.
 */
function detectFormat(lines: string[]): ExportFormat | null {
  for (const line of lines) {
    const candidate = line.replace(LEADING_MARKS, '')
    if (IOS_HEADER.test(candidate)) return 'ios'
    if (ANDROID_HEADER.test(candidate)) return 'android'
  }
  return null
}

const ATTACHED = /<attached: ([^>]+)>/

/** Splits an iOS "<attached: file>" reference out of a message body. */
export function splitAttachment(body: string): { text: string; file?: string } {
  const m = body.match(ATTACHED)
  return m ? { text: body.replace(ATTACHED, '').trim(), file: m[1] } : { text: body }
}

function normalizeRaw(text: string): string {
  return text
    .replace(/[\u202f\u00a0]/g, ' ')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
}

function parseTimestamp(datePart: string, timePart: string): Date {
  const [day, month, rawYear] = datePart.split('/').map((n) => parseInt(n, 10))
  const year = rawYear < 100 ? 2000 + rawYear : rawYear
  const match = timePart
    .trim()
    .match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i)
  if (!match) {
    return new Date(year, month - 1, day)
  }
  let hours = parseInt(match[1], 10)
  const minutes = parseInt(match[2], 10)
  const seconds = match[3] ? parseInt(match[3], 10) : 0
  const meridiem = match[4]?.toLowerCase()
  if (meridiem === 'pm' && hours !== 12) hours += 12
  if (meridiem === 'am' && hours === 12) hours = 0
  return new Date(year, month - 1, day, hours, minutes, seconds)
}

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
}

export function formatDayLabel(date: Date): string {
  return date.toLocaleDateString(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

export function formatTime(date: Date): string {
  return date.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  })
}

export { dayKey }

export function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

export type TimelineYear = {
  year: number
  months: { key: string; label: string }[]
}

export function buildChatTimeline(messages: ChatMessage[]): TimelineYear[] {
  const byYear = new Map<number, Map<string, string>>()

  for (const m of messages) {
    const y = m.timestamp.getFullYear()
    const mk = monthKey(m.timestamp)
    if (!byYear.has(y)) byYear.set(y, new Map())
    const months = byYear.get(y)!
    if (!months.has(mk)) {
      months.set(
        mk,
        m.timestamp.toLocaleDateString(undefined, { month: 'long' }),
      )
    }
  }

  return [...byYear.entries()]
    .sort(([a], [b]) => a - b)
    .map(([year, monthsMap]) => ({
      year,
      months: [...monthsMap.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, label]) => ({ key, label })),
    }))
}

export function parseChatExport(raw: string): ParseResult {
  const text = normalizeRaw(raw)
  const lines = text.split('\n')
  const messages: ChatMessage[] = []
  let unparsedLineCount = 0
  let id = 0
  const format = detectFormat(lines)
  const headerPattern =
    format === 'ios' ? IOS_HEADER : format === 'android' ? ANDROID_HEADER : null

  for (const line of lines) {
    const trimmed = line.trimEnd()
    if (trimmed === '') continue

    const header = headerPattern
      ? trimmed.replace(LEADING_MARKS, '').match(headerPattern)
      : null
    if (header) {
      const [, datePart, timePart, rest] = header
      const timestamp = parseTimestamp(datePart, timePart)
      const msgMatch = rest.match(SENDER_AND_BODY)
      if (msgMatch) {
        messages.push({
          id: String(id++),
          timestamp,
          sender: msgMatch[1].trim(),
          body: (msgMatch[2] ?? '').replace(LEADING_MARKS, ''),
        })
      } else {
        messages.push({
          id: String(id++),
          timestamp,
          sender: '',
          body: rest.trim(),
          isSystem: true,
        })
      }
      continue
    }

    if (messages.length > 0) {
      const last = messages[messages.length - 1]
      last.body += (last.body ? '\n' : '') + trimmed
    } else {
      unparsedLineCount++
    }
  }

  return { messages, format, unparsedLineCount }
}

export function senderColor(sender: string, palette: string[]): string {
  if (!sender) return palette[0]
  let hash = 0
  for (let i = 0; i < sender.length; i++) {
    hash = (hash * 31 + sender.charCodeAt(i)) | 0
  }
  return palette[Math.abs(hash) % palette.length]
}
