# claude-statusbar-box

The **box** status bar for Claude Code: a single rounded box below the prompt, drawn by a
shell script. It shows model, effort, context usage, output style, folder, git branch,
lines changed, session duration, cost, 5-hour and 7-day limits, cache hits, version and
clock. Segments wrap to more rows when the terminal is narrow.

It is the alternative to **duo** ([claude-statusbar](../claude-statusbar/README.md)).
Use one at a time: with both active, the box is drawn under the duo bars.

## Requirements

- Claude Code, bash, jq and git.
- macOS for the 5-hour reset time: it uses `date -r <timestamp>`, which GNU `date` on
  Linux does not support. The other segments do not depend on it.

## Apply

If duo is installed, remove it first:

```sh
claude plugin uninstall statusbar@davdaz-config
```

From the root of this repo, after backing up any existing `~/.claude/statusline.sh` and
`~/.claude/settings.json`:

```sh
cp modules/claude-statusbar-box/files/statusline.sh ~/.claude/statusline.sh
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

Restart Claude Code if duo was active.

## Verify

```sh
echo '{"model":{"display_name":"Opus"},"context_window":{"used_percentage":42}}' \
  | COLUMNS=120 ~/.claude/statusline.sh      # prints a rounded box
jq .statusLine ~/.claude/settings.json       # shows the command above
```

## Undo

Remove the `statusLine` key from `~/.claude/settings.json` and delete
`~/.claude/statusline.sh`, or restore their backups.
