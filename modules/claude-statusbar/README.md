# claude-statusbar

The **duo** status bar: a Claude Code plugin that draws two bars:

- **Above the prompt:** model and effort, output style, folder, git branch and diff,
  clock, session duration and working state. Extra rows show running subagents and a
  high context warning.
- **Below the prompt:** context usage, 5-hour and 7-day limits with their reset times,
  prompt cache hit rate and countdown (or the tokens to
  cache again once it expires), and estimated cost. Its frame uses the session color.

It also remembers the last `/color` on each machine and applies it when a session starts.
Until one is chosen it uses `purple`; `/color default` turns it off.

It is the alternative to **box** ([claude-statusbar-box](../claude-statusbar-box/README.md)).
Use one at a time.

The source is in [`plugin/`](plugin/). Its text is in Spanish.

## Requirements

- Claude Code with support for plugin `hooks` modules (made on 2.1.358).
- git, for the branch and diff.

## Apply

From the root of this repo:

```sh
claude plugin marketplace add "$(pwd)"
claude plugin install statusbar@davdaz-config
```

Keep the clone where it is: Claude Code reads the plugin from it.

If `claude plugin list` shows `statusbar@local-mods` (the original machine), uninstall
that one first, or two copies will be active:

```sh
claude plugin uninstall statusbar@local-mods
```

If box is active, back up `~/.claude/settings.json` and remove its `statusLine` key, or the
box will be drawn under these bars.

Restart Claude Code to see the bars.

## Verify

```sh
claude plugin list                                      # statusbar@davdaz-config, enabled
claude plugin test modules/claude-statusbar/plugin      # all tests pass
```

## Undo

```sh
claude plugin uninstall statusbar@davdaz-config
claude plugin marketplace remove davdaz-config
```
