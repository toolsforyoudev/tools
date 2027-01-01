/** Reads markdown tables and writes them the way each chat app wants them. */

export type Table = { header: string[]; rows: string[][]; right: boolean[] }

/** Widest monospace line that does not wrap in WhatsApp on a typical phone. */
const PHONE_COLUMNS = 34

// --- Parsing ---------------------------------------------------------------

const splitRow = (line: string): string[] => {
  const cells: string[] = []
  let cell = ''
  const body = line.trim().replace(/^\|/, '')
  for (let i = 0; i < body.length; i++) {
    if (body[i] === '\\' && body[i + 1] === '|') {
      cell += '|'
      i++
    } else if (body[i] === '|') {
      cells.push(cell.trim())
      cell = ''
    } else {
      cell += body[i]
    }
  }
  // Text after the last pipe is a cell only where the row has no closing pipe.
  if (cell.trim() !== '') cells.push(cell.trim())
  return cells
}

const isDelimiter = (line: string): boolean =>
  line.includes('-') && line.includes('|') && splitRow(line).every(c => /^:?-+:?$/.test(c))

export const parseTables = (markdown: string): Table[] => {
  const lines = markdown.split(/\r?\n/)
  const tables: Table[] = []
  let fence: string | null = null

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? ''
    const mark = /^\s*(`{3,}|~{3,})(.*)$/.exec(line)
    if (mark) {
      const run = mark[1] ?? ''
      if (fence === null) fence = run
      else if (run[0] === fence[0] && run.length >= fence.length && mark[2]?.trim() === '') fence = null
      continue
    }
    if (fence !== null || !line.includes('|')) continue

    const delimiter = lines[i + 1] ?? ''
    if (!isDelimiter(delimiter)) continue
    const header = splitRow(line)
    const marks = splitRow(delimiter)
    if (header.length !== marks.length) continue

    const rows: string[][] = []
    let at = i + 2
    for (; at < lines.length && (lines[at] ?? '').includes('|'); at++) {
      const cells = splitRow(lines[at] ?? '')
      rows.push(header.map((_, column) => cells[column] ?? ''))
    }
    tables.push({ header, rows, right: marks.map(m => /^-+:$/.test(m)) })
    i = at - 1
  }
  return tables
}

// --- Inline markdown -------------------------------------------------------

type Style = {
  text: (s: string) => string
  code: (s: string) => string
  bold: (s: string) => string
  italic: (s: string) => string
  strike: (s: string) => string
  link: (label: string, url: string) => string
  br: string
}

const INLINE = new RegExp(
  [
    /\\([!-/:-@[-`{-~])/, // 1 escaped mark
    /(`+)(.+?)\2/, // 3 code
    /\*\*(.+?)\*\*/, // 4 bold
    /(?<!\w)__(.+?)__(?!\w)/, // 5 bold
    /~~(.+?)~~/, // 6 strike
    /\[([^\]]+)\]\(([^)\s]+)\)/, // 7, 8 link
    /(?<![\w*])\*(?!\s)([^*]*[^\s*])\*(?![\w*])/, // 9 italic
    /(?<!\w)_(?!\s)([^_]*[^\s_])_(?!\w)/, // 10 italic
    /(<br\s*\/?>)/, // 11 line break
  ]
    .map(part => part.source)
    .join('|'),
  'gi',
)

const inline = (source: string, style: Style): string => {
  let out = ''
  let from = 0
  for (const m of source.matchAll(INLINE)) {
    out += style.text(source.slice(from, m.index))
    from = m.index + m[0].length
    const bold = m[4] ?? m[5]
    const italic = m[9] ?? m[10]
    if (m[1] !== undefined) out += style.text(m[1])
    else if (m[3] !== undefined) out += style.code(m[3].trim())
    else if (bold !== undefined) out += style.bold(inline(bold, style))
    else if (m[6] !== undefined) out += style.strike(inline(m[6], style))
    else if (m[7] !== undefined) out += style.link(inline(m[7], style), m[8] ?? '')
    else if (italic !== undefined) out += style.italic(inline(italic, style))
    else out += style.br
  }
  return out + style.text(source.slice(from))
}

const same = (s: string): string => s
const linkText = (label: string, url: string): string => (label === url ? url : `${label} (${url})`)

const PLAIN: Style = {
  text: same, code: same, bold: same, italic: same, strike: same, link: linkText, br: ' ',
}

const WHATSAPP: Style = {
  text: same,
  code: s => `\`${s}\``,
  bold: s => `*${s}*`,
  italic: s => `_${s}_`,
  strike: s => `~${s}~`,
  link: linkText,
  br: ' ',
}

const escapeHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const HTML: Style = {
  text: escapeHtml,
  code: s => `<code>${escapeHtml(s)}</code>`,
  bold: s => `<strong>${s}</strong>`,
  italic: s => `<em>${s}</em>`,
  strike: s => `<s>${s}</s>`,
  link: (label, url) =>
    /^(https?:|mailto:)/i.test(url) ? `<a href="${escapeHtml(url)}">${label}</a>` : label,
  br: '<br>',
}

export const plainCell = (cell: string): string => inline(cell, PLAIN)

// --- Output ----------------------------------------------------------------

/** Terminal/monospace cells a string takes: 2 for CJK and emoji, 0 for joiners. */
export const displayWidth = (s: string): number => {
  let width = 0
  for (const char of s) {
    const c = char.codePointAt(0) ?? 0
    if (c === 0x200d || (c >= 0xfe00 && c <= 0xfe0f) || (c >= 0x300 && c <= 0x36f)) continue
    const isWide =
      (c >= 0x1100 && c <= 0x115f) || (c >= 0x2e80 && c <= 0xa4cf) ||
      (c >= 0xac00 && c <= 0xd7a3) || (c >= 0xf900 && c <= 0xfaff) ||
      (c >= 0xff00 && c <= 0xff60) || (c >= 0x1f300 && c <= 0x1faff) ||
      c === 0x2705 || c === 0x274c || c === 0x2b50
    width += isWide ? 2 : 1
  }
  return width
}

/** A real table. No colors, so it reads in the light and dark themes of Teams. */
export const toHtml = (tables: readonly Table[]): string => {
  const draw = ({ header, rows, right }: Table): string => {
    const cell = (tag: 'th' | 'td') => (value: string, column: number) =>
      `<${tag} style="border:1px solid #8a8a8a;padding:4px 8px;text-align:${right[column] ? 'right' : 'left'}">${inline(value, HTML)}</${tag}>`
    const body = rows.map(row => `<tr>${row.map(cell('td')).join('')}</tr>`).join('')
    return `<table style="border-collapse:collapse"><thead><tr>${header.map(cell('th')).join('')}</tr></thead><tbody>${body}</tbody></table>`
  }
  return tables.map(draw).join('<br>')
}

/**
 * WhatsApp has no tables. A narrow one becomes an aligned monospace block; a
 * wide one would wrap into noise on a phone, so each row becomes a short card.
 */
export const toWhatsApp = (tables: readonly Table[]): string => {
  const draw = ({ header, rows, right }: Table): string => {
    const grid = [header, ...rows].map(row => row.map(c => plainCell(c).replace(/```/g, "'''")))
    const widths = header.map((_, column) =>
      Math.max(1, ...grid.map(row => displayWidth(row[column] ?? ''))),
    )
    const total = widths.reduce((sum, w) => sum + w, 0) + 2 * (widths.length - 1)

    if (total <= PHONE_COLUMNS || rows.length === 0 || header.length === 1) {
      const lines = grid.map(row =>
        row
          .map((value, column) => {
            const gap = ' '.repeat((widths[column] ?? 0) - displayWidth(value))
            return right[column] ? gap + value : value + gap
          })
          .join('  ')
          .trimEnd(),
      )
      lines.splice(1, 0, widths.map(w => '-'.repeat(w)).join('  '))
      return `\`\`\`\n${lines.join('\n')}\n\`\`\``
    }

    return rows
      .map(row => {
        const title = plainCell(row[0] ?? '') || '-'
        const facts = row.slice(1).flatMap((value, at) => {
          const name = plainCell(header[at + 1] ?? '')
          if (value === '') return []
          return [`• ${name === '' ? '' : `${name}: `}${inline(value, WHATSAPP)}`]
        })
        return [`*${title}*`, ...facts].join('\n')
      })
      .join('\n\n')
  }
  return tables.map(draw).join('\n\n')
}

export const toMarkdown = (tables: readonly Table[]): string => {
  const line = (cells: readonly string[]) =>
    `| ${cells.map(c => c.replace(/\|/g, '\\|')).join(' | ')} |`
  return tables
    .map(({ header, rows, right }) =>
      [line(header), line(right.map(r => (r ? '---:' : '---'))), ...rows.map(line)].join('\n'),
    )
    .join('\n\n')
}
