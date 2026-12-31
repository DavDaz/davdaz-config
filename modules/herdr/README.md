# herdr

Complete herdr config, based on the one Omarchy ships. The prefix is `ctrl+a`.

| Keys | Action |
| --- | --- |
| `alt+h` / `alt+l` | previous / next tab |
| `alt+j` / `alt+k` | next / previous workspace |
| `alt+shift+h/j/k/l` | focus the split to the left / down / up / right |

The arrow-key versions keep working. It also sets the `kanagawa` theme, borderless panes
and the tab bar.

## Requirements

- herdr (made on 0.9.5).

## Apply

1. Back up `~/.config/herdr/config.toml` if it exists.
2. Copy [`files/config.toml`](files/config.toml) to `~/.config/herdr/config.toml`.
3. If herdr is running, run `herdr server reload-config`.

If the owner asks only for the navigation keys, keep the existing file and merge just
`focus_pane_*`, `previous_tab`, `next_tab`, `previous_workspace` and `next_workspace`
from `[keys]`. Check that no other action already uses those keys.

`version_check = false` is there because pacman updates herdr on Omarchy. Remove it on
a machine where herdr updates itself.

## Verify

```sh
herdr config check      # config: ok
```

## Undo

Restore the backup and run `herdr server reload-config`.
