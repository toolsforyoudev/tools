import { expect, test } from 'claude-code/testing'

import { cfHtml, macScript } from '../hooks/clipboard'
import { displayWidth, parseTables, toHtml, toMarkdown, toWhatsApp } from '../hooks/table'

const SMALL = '| Name | Qty |\n|:---|---:|\n| Apple | 5 |\n| Fig | 12 |'

test('reads a table among prose, and not one in a code fence', async () => {
  const md = `Hi\n\n${SMALL}\n\nBye | now\n\n\`\`\`md\n${SMALL}\n\`\`\``
  expect(parseTables(md)).toEqual([
    { header: ['Name', 'Qty'], rows: [['Apple', '5'], ['Fig', '12']], right: [false, true] },
  ])
})

test('keeps escaped pipes and empty cells, and squares ragged rows', async () => {
  const [table] = parseTables('a | b | c\n-|-|-\nx \\| y | | z\none')
  expect(table?.rows).toEqual([['x | y', '', 'z']])
  expect(parseTables('|a|b|\n|-|-|\n|1|\n|1|2|3|')[0]?.rows).toEqual([['1', ''], ['1', '2']])
  expect(parseTables('|a|b|\n|-|-|\n|1||')[0]?.rows).toEqual([['1', '']])
})

test('prose with a rule under it is no table', async () => {
  expect(parseTables('a | b\n---\nc')).toEqual([])
})

test('a narrow table is an aligned monospace block for WhatsApp', async () => {
  expect(toWhatsApp(parseTables(SMALL))).toBe(
    '```\nName   Qty\n-----  ---\nApple    5\nFig     12\n```',
  )
})

test('a wide table is a card per row for WhatsApp', async () => {
  const md =
    '| Feature | Status | Notes |\n|---|---|---|\n| **Login** | `done` | Works with every provider we support |\n| Export | | See [docs](https://x.dev/a) |'
  expect(toWhatsApp(parseTables(md))).toBe(
    '*Login*\n• Status: `done`\n• Notes: Works with every provider we support\n\n*Export*\n• Notes: See docs (https://x.dev/a)',
  )
})

test('wide characters count two columns', async () => {
  expect(displayWidth('日本')).toBe(4)
  expect(displayWidth('✅')).toBe(2)
  expect(displayWidth('é')).toBe(1)
})

test('HTML is escaped, and only web and mail links stay links', async () => {
  const html = toHtml(
    parseTables('|a|b|\n|-|-|\n|<script>x</script>|[go](javascript:x) [ok](https://x.dev)|'),
  )
  expect(html).toContain('&lt;script&gt;')
  expect(html).not.toContain('javascript:')
  expect(html).toContain('<a href="https://x.dev">ok</a>')
})

test('names with underscores and globs are left alone', async () => {
  const html = toHtml(parseTables('|a|b|\n|-|-|\n|my_var_name|*.ts, *.js|'))
  expect(html).toContain('>my_var_name<')
  expect(html).toContain('>*.ts, *.js<')
})

test('markdown comes back as it was read', async () => {
  const tables = parseTables('|a|b|\n|-|-:|\n|x \\| y|**1**|')
  expect(parseTables(toMarkdown(tables))).toEqual(tables)
})

test('Windows offsets are bytes, not characters', async () => {
  const html = '<b>日本</b>'
  const bytes = new TextEncoder().encode(cfHtml(html))
  const at = (name: string) =>
    Number(new RegExp(`${name}:(\\d+)`).exec(new TextDecoder().decode(bytes))?.[1])
  const cut = bytes.slice(at('StartFragment'), at('EndFragment'))
  expect(new TextDecoder().decode(cut)).toBe(html)
  expect(at('EndHTML')).toBe(bytes.length)
})

test('table text cannot break out of the macOS script', async () => {
  expect(macScript('', `"); evil("`)).toContain('\\"); evil(\\"')
})
