# claude-statusbar

Claude Code plugin that draws two bars:

- **Above the prompt:** model and effort, folder, git branch and diff, active agent,
  clock, session duration and working state. Extra rows show running subagents and a
  high context warning.
- **Below the prompt:** context usage, 5-hour and 7-day limits with their reset times,
  and estimated cost. Its frame uses the session color.

It also remembers the last `/color` on each machine and applies it when a session starts.
Until one is chosen it uses `purple`; `/color default` turns it off.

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
