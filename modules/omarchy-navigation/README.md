# omarchy-navigation

Vim-style window navigation for Omarchy (Hyprland).

| Keys | Action |
| --- | --- |
| `super+h/j/k/l` | focus the window to the left / down / up / right |
| `super+shift+h/j/k/l` | swap the window in that direction |
| `super+ctrl+shift+j` | toggle window split (Omarchy default: `super+j`) |
| `super+ctrl+shift+k` | keybindings menu (Omarchy default: `super+k`) |
| `super+ctrl+shift+l` | cycle workspace layout (Omarchy default: `super+l`) |

The arrow-key versions keep working.

## Requirements

- Omarchy with Lua config, meaning `~/.config/hypr/bindings.lua` exists (made on 4.6.3).
  Older versions use `bindings.conf`, where this snippet does not work.

## Apply

[`files/bindings.lua`](files/bindings.lua) is a snippet, not a whole file. Never replace
the user's `bindings.lua` with it.

1. If `~/.config/hypr/bindings.lua` already contains `Vim-style window navigation`, it
   is applied: compare that block with the snippet and update it only if it differs.
2. Otherwise, back up the file and append the snippet to its end.
3. Run `hyprctl reload`.

## Verify

```sh
hyprctl configerrors    # no errors
hyprctl binds -j | jq -r '.[] | select(.modmask == 64 and (.key | test("^[HJKL]$"; "i"))) | "\(.key) \(.description)"'
```

The second command must list "Focus on left/below/above/right window", once each.

## Undo

Restore the backup, or delete the block, and run `hyprctl reload`.
