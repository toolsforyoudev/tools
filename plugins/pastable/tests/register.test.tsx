import { expect, mock, test } from 'claude-code/testing'

const TABLE = '| Name | Qty |\n|---|---|\n| Apple | 5 |'
const viewport = (isFullscreen: boolean) => ({ columns: 120, rows: 40, isFullscreen })

const message = (text: string, isFullscreen = true) =>
  ({
    plugin: 'pastable',
    surface: 'terminal',
    component: 'AssistantMessage',
    requestId: 'm1',
    viewport: viewport(isFullscreen),
    props: { text, isFirstOfReply: true },
  }) as const

const PRESENTATION = { isFullscreen: true, columns: 120 }

test('Teams gets HTML, WhatsApp gets text alone', async ($, on) => {
  mock.env(on, {})
  const ran: string[] = []
  const copied: string[] = []
  const toasts: unknown[] = []
  on('process.run', (_, e) => {
    ran.push(e.init?.stdin ?? '')
    return {
      value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
    }
  })
  on('ui.copy', (_, e) => {
    copied.push(e.text)
    return { value: { isCopied: true } }
  })
  on('ui.toast', (_, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })

  const ui = await $.ui.mount(message(`Here:\n\n${TABLE}`))
  await ui.press({ key: 'teams:0' })
  expect(ran.length).toBe(1)
  expect(ran[0]).toContain('<table')
  expect(copied).toEqual([])

  await ui.press({ key: 'whatsapp:0' })
  expect(ran.length).toBe(1)
  expect(copied[0]).toContain('```\nName   Qty')
  expect(toasts).toEqual([
    'Table copied for Teams. Paste it in.',
    'Table copied for WhatsApp. Paste it in.',
  ])
  await ui.unmount()
})

test('over SSH it falls back to text and says so', async ($, on) => {
  mock.env(on, { SSH_CONNECTION: '1.2.3.4' })
  const toasts: string[] = []
  on('ui.copy', () => ({ value: { isCopied: true } }))
  on('ui.toast', (_, e) => {
    toasts.push(String(e.text))
    return { value: undefined }
  })
  const ui = await $.ui.mount(message(TABLE))
  await ui.press({ key: 'teams:0' })
  expect(toasts[0]).toContain('text only')
  await ui.unmount()
})

test('a reply without a table, or off fullscreen, is untouched', async $ => {
  for (const site of [message('No table'), message(TABLE, false)]) {
    const ui = await $.ui.mount(site)
    expect(await ui.find({ type: 'Button' })).toBeUndefined()
    await ui.unmount()
  }
})

test('the command copies, picks by number, and explains itself', async ($, on) => {
  mock.env(on, {})
  const copied: string[] = []
  on('session.messages', () => ({
    value: [
      { role: 'assistant', text: `${TABLE}\n\n|Second|\n|-|\n|two|\n`, toolUses: [] },
      { role: 'user', text: 'thanks', toolUses: [] },
    ],
  }))
  on('ui.copy', (_, e) => {
    copied.push(e.text)
    return { value: { isCopied: true } }
  })
  const run = async (args: string) =>
    (await $.command.run({ command: 'pastable', args, origin: { kind: 'composer' }, presentation: PRESENTATION })).text

  expect(await run('markdown 2')).toContain('Table copied')
  expect(copied[0]).toContain('Second')
  expect(copied[0]).not.toContain('Apple')
  expect(await run('whatsapp')).toContain('2 tables copied')
  expect(await run('whatsapp 9')).toContain('only 2')
  expect(await run('slack')).toContain('Usage')
})
