# ccenv

Two Claude Code environments on one machine, and a tool to manage them:

- **`claude`**: the full setup in `~/.claude`, unchanged.
- **`cl`**: a minimal profile in `~/.claude-clean`. Extras are added per session:
  `cl +aws +docs`. `cl help` lists the available extras and what each one loads.
- **`ccenv`**: shows and changes what each environment loads.

```text
ccenv                                open the interface
ccenv status [claude|cl] [--json]    what each environment loads
ccenv diff [claude|cl] [--review]    what changed since the last review
ccenv measure <claude|cl> [+extra]   real numbers from /context, no tokens spent
ccenv set <env> <item> <state> [extra]
```

Items are `category:name`, for example `plugin:engram@engram` or `skill:caveman`. In
`claude` an item is `on` or `off`. In `cl` it is `off`, `extra` (loaded with `cl +name`)
or `always`. Changes apply to the next session.

Numbers with `~` are estimated from disk (characters / 4). `ccenv measure` gets the real
ones.

## Requirements

- Claude Code, fish, `jq` and [Bun](https://bun.sh).
- `~/.local/bin` in `PATH`.

## Apply

From the root of this repo:

```sh
cd modules/ccenv
bun install
bun run build
mkdir -p ~/.local/bin ~/.config/fish/functions ~/.claude-clean
cp dist/ccenv ~/.local/bin/ccenv
cp shell/cl.fish ~/.config/fish/functions/cl.fish
cp files/CLAUDE.md files/profile.json ~/.claude-clean/
```

If `~/.claude-clean/CLAUDE.md` or `profile.json` already exists, do not replace it
without asking: `profile.json` holds the extras chosen on that machine.

`files/profile.json` starts empty. Add what this machine has, taken from `claude`:

```sh
ccenv set cl mcp:engram always
ccenv set cl mcp:context7 extra docs
ccenv set cl skill:wi-monitor extra devops
```

Skills are linked, not copied. MCP configs are copied to `~/.claude-clean/mcp/` and may
hold credentials: never commit them here.

`cl` signs in separately from `claude`: run `/login` the first time if it asks.

## Verify

```sh
bun test            # in modules/ccenv, all tests pass
fish -c 'cl help'   # lists the extras of this machine
ccenv status cl
```

## Undo

```sh
rm ~/.local/bin/ccenv ~/.config/fish/functions/cl.fish
```

`~/.claude-clean` also holds the history of the `cl` sessions. Delete it only if that is
no longer needed. `~/.local/state/ccenv` holds snapshots, measurements and backups.
