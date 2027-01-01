import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderSurface, SessionMessage } from 'claude-code'

import { copy } from './clipboard'
import { displayWidth, parseTables, plainCell, toHtml, toMarkdown, toWhatsApp } from './table'
import type { Table } from './table'

const TARGETS = ['teams', 'whatsapp', 'markdown'] as const
type Target = (typeof TARGETS)[number]

const LABELS: Record<Target, string> = {
  teams: 'Teams',
  whatsapp: 'WhatsApp',
  markdown: 'Markdown',
}
const HOTKEYS: Record<Target, string> = { teams: 't', whatsapp: 'w', markdown: 'm' }
const USAGE = 'Usage: /pastable [teams|whatsapp|markdown] [table number]'

const reply = atom({ plugin: 'pastable', key: 'reply' } as const, '')

async function copyFor(
  $: EngineInterface,
  target: Target,
  tables: readonly Table[],
  surface?: RenderSurface,
): Promise<string> {
  const text = target === 'markdown' ? toMarkdown(tables) : toWhatsApp(tables)
  const copied = await copy($, {
    text,
    ...(target === 'teams' ? { html: toHtml(tables) } : {}),
    ...(surface === undefined ? {} : { surface }),
  })
  const what = tables.length === 1 ? 'Table' : `${tables.length} tables`
  if (copied === 'failed') return 'Could not reach the clipboard.'
  if (target === 'teams' && copied === 'plain') {
    return `${what} copied as text only: this terminal cannot put a rich table on your clipboard.`
  }
  return `${what} copied for ${LABELS[target]}. Paste it in.`
}

/** The newest reply with a table; `isThisTurn` stops at the person's prompt. */
const findReply = (messages: readonly SessionMessage[], isThisTurn: boolean): string => {
  for (const message of [...messages].reverse()) {
    if (message.role === 'assistant') {
      if (parseTables(message.text).length > 0) return message.text
    } else if (isThisTurn && !message.toolResults?.length) {
      return ''
    }
  }
  return ''
}

const nameOf = (table: Table, at: number): string => {
  const name = table.header.map(plainCell).filter(Boolean).join(', ')
  const short = displayWidth(name) > 28 ? `${[...name].slice(0, 27).join('')}…` : name
  return `${at + 1}. ${short}`
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'pastable',
      description: 'Copy the last table for Teams, WhatsApp or as markdown',
      argumentHint: '[teams|whatsapp|markdown] [table number]',
    })
    return next(e)
  })

  on('command.run', { command: 'pastable' }, async ($, e) => {
    const say = (text: string) => ({ text, isTextDisplayOnly: true as const })
    let target: Target = 'teams'
    let number: number | undefined
    for (const word of e.args.toLowerCase().split(/\s+/).filter(Boolean)) {
      const named = TARGETS.find(one => one === word)
      if (named) target = named
      else if (/^[1-9]\d*$/.test(word)) number = Number(word)
      else return say(USAGE)
    }

    const tables = parseTables(findReply(await $.session.messages(), false))
    if (tables.length === 0) return say('No table in this conversation yet.')
    const picked = number === undefined ? tables : tables.slice(number - 1, number)
    if (picked.length === 0) return say(`The last reply with tables has only ${tables.length}.`)
    return say(await copyFor($, target, picked))
  })

  // The bar above the prompt follows the last turn.
  on('prompt.submit', async ($, e, next) => {
    await update($, reply, () => '')
    return next(e)
  })
  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      const found = parseTables(e.answer).length > 0
        ? e.answer
        : findReply(await $.session.messages(), true)
      await update($, reply, () => found)
    }
    return next(e)
  })

  // Fullscreen takes clicks in the transcript: buttons sit under each table.
  on('ui.render', { component: 'AssistantMessage', surface: 'terminal' }, async ($, e, next) => {
    if (e.viewport?.isFullscreen !== true) return next(e)
    const tables = parseTables(e.props.text)
    if (tables.length === 0) return next(e)

    const { Box, Button, Text } = $.ui.resolve(e)
    return (
      <Box flexDirection="column">
        {await next(e)}
        {tables.map((table, at) => (
          <Box gap={1} paddingLeft={2}>
            <Text dimColor>{tables.length === 1 ? 'Copy table' : `Copy ${nameOf(table, at)}`}</Text>
            {TARGETS.map(target => (
              <Button
                key={`${target}:${at}`}
                label={LABELS[target]}
                {...(target === 'teams' ? { variant: 'primary' as const } : {})}
                onPress={async press => {
                  $.ui.toast(await copyFor($, target, [table], press.surface))
                }}
              />
            ))}
          </Box>
        ))}
      </Box>
    )
  })

  // The main screen prints the transcript into scrollback, where nothing can be
  // pressed, so there the buttons sit above the prompt.
  on('ui.render', { component: 'AbovePrompt', surface: 'terminal' }, async ($, e, next) => {
    if (e.viewport?.isFullscreen === true || e.props.hasSurvey) return next(e)
    const tables = parseTables(await read($, reply))
    if (tables.length === 0) return next(e)

    const { Box, Button, Text } = $.ui.resolve(e)
    return (
      <Box gap={1}>
        <Text dimColor>{tables.length === 1 ? 'Copy table' : `Copy ${tables.length} tables`}</Text>
        {TARGETS.map(target => (
          <Button
            key={target}
            label={LABELS[target]}
            hotkey={HOTKEYS[target]}
            onPress={async press => {
              $.ui.toast(await copyFor($, target, tables, press.surface))
            }}
          />
        ))}
        <Text dimColor>{e.props.isFocused ? 'press t, w or m' : 'ctrl+x tab, or /pastable'}</Text>
      </Box>
    )
  })
}
