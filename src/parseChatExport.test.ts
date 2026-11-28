import { describe, expect, it } from 'vitest'
import {
  buildChatTimeline,
  parseChatExport,
  splitAttachment,
} from './parseChatExport'

const SAMPLE = `24/02/2016, 12:43 pm - sara: Hi
24/02/2016, 7:22 pm - Omar: Hi Back
25/02/2016, 1:33 am - sara: Are you comming
25/02/2016, 1:34 am - Omar: yes
25/02/2016, 1:34 am - sara: Oki`

describe('parseChatExport', () => {
  it('parses WhatsApp-style lines with Arabic text', () => {
    const { messages, unparsedLineCount } = parseChatExport(SAMPLE)
    expect(unparsedLineCount).toBe(0)
    expect(messages).toHaveLength(5)
    expect(messages[0].sender).toBe('sara')
    expect(messages[0].body).toBe('Hi')
    expect(messages[1].sender).toBe('Omar')
    expect(messages[1].body).toBe('Hi Back')
    expect(messages[4].body).toBe('Oki')
  })

  it('merges continuation lines into the previous message', () => {
    const raw = `24/02/2016, 12:43 pm - sara: line one
second line`
    const { messages } = parseChatExport(raw)
    expect(messages).toHaveLength(1)
    expect(messages[0].body).toBe('line one\nsecond line')
  })

  it('normalizes narrow no-break space before am/pm', () => {
    const raw = '24/02/2016, 12:43\u202fpm - sara: hi'
    const { messages } = parseChatExport(raw)
    expect(messages).toHaveLength(1)
    expect(messages[0].body).toBe('hi')
  })

  it('parses iOS bracketed lines with seconds and direction marks', () => {
    const raw =
      '\u200e[16/11/2025, 11:06:23\u202fAM] Mohamed: \u200edocument omitted\r\n' +
      '[16/11/2025, 1:07:20\u202fPM] hesham: ok\r\nmore\r\n'
    const { messages, unparsedLineCount } = parseChatExport(raw)
    expect(unparsedLineCount).toBe(0)
    expect(messages).toHaveLength(2)
    expect(messages[0].sender).toBe('Mohamed')
    expect(messages[0].body).toBe('document omitted')
    expect(messages[0].timestamp).toEqual(new Date(2025, 10, 16, 11, 6, 23))
    expect(messages[1].body).toBe('ok\nmore')
    expect(messages[1].timestamp.getHours()).toBe(13)
  })

  it('detects the format per import and ignores the other format inside bodies', () => {
    const android = parseChatExport(
      '24/02/2016, 12:43 pm - hesham: look\n[16/11/2025, 11:06:23 AM] Mohamed: quoted',
    )
    expect(android.format).toBe('android')
    expect(android.messages).toHaveLength(1)
    expect(android.messages[0].body).toContain('quoted')

    const ios = parseChatExport(
      '[16/11/2025, 11:06:23 AM] Mohamed: look\n24/02/2016, 12:43 pm - hesham: quoted',
    )
    expect(ios.format).toBe('ios')
    expect(ios.messages).toHaveLength(1)

    expect(parseChatExport('just some text').format).toBeNull()
  })

  it('parses iOS bracketed format with seconds and LRM marks', () => {
    const raw = '\u200e[06/10/2025, 1:32:31\u202fPM] sara: \u200eimage omitted\n[06/10/2025, 1:32:31\u202fPM] sara: hi'
    const { messages, unparsedLineCount } = parseChatExport(raw)
    expect(unparsedLineCount).toBe(0)
    expect(messages).toHaveLength(2)
    expect(messages[0].sender).toBe('sara')
    expect(messages[0].body).toBe('image omitted')
    expect(messages[1].timestamp).toEqual(new Date(2025, 9, 6, 13, 32, 31))
  })

  it('splits attachment references out of the body', () => {
    expect(splitAttachment('<attached: 00000005-PHOTO-2026-03-29.jpg>')).toEqual({
      text: '',
      file: '00000005-PHOTO-2026-03-29.jpg',
    })
    expect(splitAttachment('just text')).toEqual({ text: 'just text' })
  })

  it('builds year/month timeline from messages', () => {
    const { messages } = parseChatExport(SAMPLE)
    const timeline = buildChatTimeline(messages)
    expect(timeline).toHaveLength(1)
    expect(timeline[0].year).toBe(2016)
    expect(timeline[0].months.map((m) => m.key)).toEqual(['2016-02'])
    expect(timeline[0].months[0].label.length).toBeGreaterThan(0)
  })
})
