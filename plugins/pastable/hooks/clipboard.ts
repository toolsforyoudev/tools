import type { EngineInterface, RenderSurface } from 'claude-code'

/** `rich`: HTML and text both landed. `plain`: the text alone. */
export type Copied = 'rich' | 'plain' | 'failed'

const base64 = (bytes: Uint8Array): string => {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

/** Windows' "HTML Format": byte offsets to the page and the fragment in it. */
export const cfHtml = (html: string): string => {
  const size = (s: string) => new TextEncoder().encode(s).length
  const head = (a: number, b: number, c: number, d: number) =>
    'Version:0.9\r\n' +
    [['StartHTML', a], ['EndHTML', b], ['StartFragment', c], ['EndFragment', d]]
      .map(([name, at]) => `${name}:${String(at).padStart(10, '0')}\r\n`)
      .join('')
  const open = '<html><body><!--StartFragment-->'
  const close = '<!--EndFragment--></body></html>'
  const start = size(head(0, 0, 0, 0))
  const from = start + size(open)
  const to = from + size(html)
  return head(start, to + size(close), from, to) + open + html + close
}

/** JSON is a JavaScript literal, so table text can never run as script. */
export const macScript = (html: string, text: string): string => `
ObjC.import('AppKit')
const board = $.NSPasteboard.generalPasteboard
board.clearContents
const isHtmlSet = board.setStringForType($(${JSON.stringify(`<meta charset="utf-8">${html}`)}), 'public.html')
const isTextSet = board.setStringForType($(${JSON.stringify(text)}), 'public.utf8-plain-text')
if (!isHtmlSet || !isTextSet) throw new Error('clipboard refused')
`

const WINDOWS_SCRIPT = [
  "$ErrorActionPreference='Stop'",
  'Add-Type -AssemblyName System.Windows.Forms',
  '$html=[Convert]::FromBase64String([Console]::In.ReadLine())',
  '$text=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadLine()))',
  '$data=New-Object Windows.Forms.DataObject',
  "$data.SetData('HTML Format',(New-Object IO.MemoryStream(,$html)))",
  '$data.SetText($text)',
  '[Windows.Forms.Clipboard]::SetDataObject($data,$true)',
].join(';')

async function writeRich($: EngineInterface, html: string, text: string): Promise<boolean> {
  // Over SSH these tools would fill the remote machine's clipboard.
  if ((await $.env.get('SSH_CONNECTION')) || (await $.env.get('SSH_TTY'))) return false

  const run = async (argv: string[], stdin: string): Promise<boolean> => {
    try {
      return (await $.process.run(argv, { stdin, timeoutMs: 10_000 })).exitCode === 0
    } catch {
      return false
    }
  }

  if ((await $.env.get('OS')) === 'Windows_NT' || (await $.env.get('WSL_DISTRO_NAME'))) {
    const utf8 = new TextEncoder()
    return run(
      ['powershell.exe', '-NoProfile', '-NonInteractive', '-STA', '-Command', WINDOWS_SCRIPT],
      `${base64(utf8.encode(cfHtml(html)))}\n${base64(utf8.encode(text))}\n`,
    )
  }
  if (await run(['osascript', '-l', 'JavaScript', '-'], macScript(html, text))) return true

  // Linux tools hold one format at a time, and stay alive to serve the paste:
  // their output is dropped so the call does not wait on them.
  if (await $.env.get('WAYLAND_DISPLAY')) {
    return run(['sh', '-c', 'exec wl-copy --type text/html >/dev/null 2>&1'], html)
  }
  if (await $.env.get('DISPLAY')) {
    return run(['sh', '-c', 'exec xclip -selection clipboard -t text/html >/dev/null 2>&1'], html)
  }
  return false
}

export async function copy(
  $: EngineInterface,
  { html, text, surface }: { html?: string; text: string; surface?: RenderSurface },
): Promise<Copied> {
  if (html !== undefined && (await writeRich($, html, text))) return 'rich'
  const { isCopied } = await $.ui.copy(surface === undefined ? { text } : { text, surface })
  return isCopied ? 'plain' : 'failed'
}
