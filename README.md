# davdaz-config

My personal setup, split into independent modules that an agent can apply on any machine.

## Use it on another machine

```sh
git clone git@github.com:DavDaz/davdaz-config.git
cd davdaz-config
claude
```

Then ask for what you want: "aplica la configuración de herdr", "aplica la barra de
Claude", "aplica todo". The agent follows [AGENTS.md](AGENTS.md) and the module's README.

## Modules

| Module | Kind | What it sets up |
| --- | --- | --- |
| [ccenv](modules/ccenv/README.md) | code | `cl`, a minimal Claude Code profile with extras on demand, and `ccenv` to manage it |
| [claude-statusbar](modules/claude-statusbar/README.md) | code | **duo**: Claude Code bars above and below the prompt |
| [claude-statusbar-box](modules/claude-statusbar-box/README.md) | declarative | **box**: one boxed Claude Code bar below the prompt |
| [claude-statusbar-line](modules/claude-statusbar-line/README.md) | declarative | **line**: one-line bar with the Gentleman colors, model, folder, git and context |
| [herdr](modules/herdr/README.md) | declarative | herdr keys (`alt` and `alt+shift` + `hjkl`), theme and UI |
| [omarchy-navigation](modules/omarchy-navigation/README.md) | declarative | Omarchy window focus and swap with `super` + `hjkl` |

`duo`, `box` and `line` are alternatives: apply only one. Ask for it by name, for example
"aplica la barra box" or "aplica la barra line". If none is named, or for "aplica todo",
use `duo`.

## Layout

```text
AGENTS.md                      rules for the agent applying or adding modules
.claude-plugin/marketplace.json  lists the Claude Code plugins kept in this repo
modules/<name>/
  README.md                    what it does, how to apply, verify and undo it
  files/                       declarative: config files or snippets, as they are
  plugin/                      code: a plugin with its source and tests
```
