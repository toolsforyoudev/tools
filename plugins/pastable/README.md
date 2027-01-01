# pastable

Copy tables from Claude's replies straight into Teams and WhatsApp.

![Clicking the Teams button under a table in Claude Code, then pasting it into a Teams chat as a real table (chat is an illustration)](assets/paste-into-teams.gif)

Selecting a table in a terminal gives you box characters and broken lines. Pastable puts copy buttons under every table Claude writes:

```
Copy table  [ Teams ] [ WhatsApp ] [ Markdown ]
```

| Button | What you paste |
| --- | --- |
| Teams | A real table with borders, bold text and links. Apps that accept HTML tables, such as Outlook, Word and Excel, can use it too |
| WhatsApp | A narrow table as an aligned monospace block, a wide one as a short card per row, so it stays readable on a phone |
| Markdown | The table's source, for GitHub, Notion or docs |

## Install

At the Claude Code prompt:

```
/plugin install pastable --marketplace toolsforyoudev/tools
```

Answer `y` to add the marketplace, then pick a scope.

## Use

- **Fullscreen mode:** click a button under the table.
- **Classic mode, tmux:** the buttons sit above the prompt. Press `ctrl+x` then `tab`, then `t`, `w` or `m`.
- **Anywhere:** type `/pastable`. It copies the tables of the last reply that has any.

```
/pastable                 all tables, for Teams
/pastable whatsapp        all tables, for WhatsApp
/pastable markdown 2      only the second table, as markdown
```

## Where it works

Pastable runs inside Claude Code, so it does not depend on which terminal you use.

| System | Teams button |
| --- | --- |
| macOS | Rich table, and text for apps that only take text |
| Windows, WSL | Rich table and text, through PowerShell |
| Linux | Rich table only. Needs `wl-copy` (Wayland) or `xclip` (X11) |
| SSH | Text only: a terminal cannot send a rich table to your own machine |

Built and tested with Claude Code 2.1.358 on macOS. The Windows and Linux paths have not been tried on real machines yet; please open an issue if one fails.

## What this plugin can access

When you install Pastable, Claude Code may warn that a hook "may approve or rewrite every tool call" and that it "couldn't check what this hook does". It can show this for plugins that run code. Pastable has no hook on tool calls, so it cannot approve, block or change them.

| It does | Why |
| --- | --- |
| Reads the replies in your current session | To find tables |
| Draws buttons under replies or above the prompt | To let you copy |
| Notices when you send a prompt, without changing it | To clear the previous buttons |
| Runs `osascript`, `powershell.exe`, `wl-copy` or `xclip` when you copy | To write to your clipboard |
| Reads `OS`, `WSL_DISTRO_NAME`, `SSH_CONNECTION`, `SSH_TTY`, `WAYLAND_DISPLAY` and `DISPLAY` | To pick the right clipboard tool |

It does not read your clipboard, open your project files or use the network. To check for yourself, read the three short files in [`hooks/`](hooks), or clone this repository and run `claude plugin validate plugins/pastable`, which lists every hook and call.

## Privacy

Everything happens on your machine. Pastable makes no network requests, and writes to your clipboard only when you press a button or run the command.

## Develop

```
claude --plugin-dir plugins/pastable
claude plugin test plugins/pastable
claude plugin validate plugins/pastable
```
