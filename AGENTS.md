# Instructions for agents

This repo holds the owner's personal configuration. Each folder in `modules/` is
independent, and its `README.md` is the source of truth for that module.

## Applying a module

1. Match the request to a module in the `README.md` table. "Everything" means every
   module whose program is installed on this machine.
2. Read the module's README and check its requirements. If the program is missing, say
   so; do not install it without asking.
3. Compare the current config with the module's files. If it is already applied, stop
   and say so.
4. Before changing an existing file, copy it to `<file>.bak.<unix timestamp>`. If it has
   settings the module would remove, show them and ask before replacing it.
5. Follow **Apply**, then run **Verify** and report the actual result.

Apply only what was asked for. Do not edit files in this repo while applying a module.

## Adding or updating a module

- Declarative config goes in `modules/<name>/files/`, code in its own folder
  (`plugin/`, `src/`) with its tests.
- Every module has a `README.md` with these sections: Requirements, Apply, Verify, Undo.
- Add the module to the table in the root `README.md`. A Claude Code plugin also goes in
  `.claude-plugin/marketplace.json`.
- Never commit secrets, tokens, logs, session state or backups. Leave out values that
  belong to one machine (monitors, absolute home paths, hostnames).
- When a setting changes on a machine and the owner wants to keep it, copy it back here.
