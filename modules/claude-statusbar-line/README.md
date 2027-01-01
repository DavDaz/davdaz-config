# claude-statusbar-line

A one-line status bar for Claude Code, drawn by a shell script with the Gentleman colors
(ANSI 256). It shows model (with an icon per family), folder, git branch with `*` when
dirty, lines added and removed, and a context usage bar. MCP servers are not shown in this
line; the script reads them only to cache them.

It is another alternative to **duo** ([claude-statusbar](../claude-statusbar/README.md))
and **box** ([claude-statusbar-box](../claude-statusbar-box/README.md)). Use one at a time:
all three set the `statusLine` key in `~/.claude/settings.json`.

## Requirements

- Claude Code.
- bash, jq and git.
- macOS: the script uses `stat -f %m` for the MCP cache age, which is BSD syntax. It was
  written and tested on macOS only.

## Apply

From the root of this repo, after backing up any existing `~/.claude/statusline.sh` and
`~/.claude/settings.json`:

```sh
cp modules/claude-statusbar-line/files/statusline.sh ~/.claude/statusline.sh
chmod +x ~/.claude/statusline.sh
```

Then set this key in `~/.claude/settings.json`, keeping all the others:

```json
"statusLine": {
  "type": "command",
  "command": "~/.claude/statusline.sh",
  "padding": 0
}
```

If duo or box is active, remove their plugin or `statusLine` key first. Show the
settings to the owner before replacing one. Restart Claude Code to see the change.

## Verify

```sh
echo '{"model":{"display_name":"Opus"},"workspace":{"current_dir":"'"$PWD"'"},"context_window":{"context_window_size":200000,"current_usage":{"input_tokens":50000}}}' \
  | ~/.claude/statusline.sh                    # prints one line with model, folder and a ctx bar
jq .statusLine ~/.claude/settings.json         # shows the command above
```

## Undo

Remove the `statusLine` key from `~/.claude/settings.json` and delete
`~/.claude/statusline.sh`, or restore their backups.
