import { chmodSync, copyFileSync, existsSync, mkdirSync, symlinkSync } from "node:fs";
import { basename, join } from "node:path";
import { withState, type ClState } from "../domain/profile.ts";
import type { EnvId, Item, State } from "../domain/types.ts";
import { listDir, readJson, writeJson } from "./files.ts";
import { readInventory, readProfile } from "./inventory.ts";
import { spawnRunner, type Runner } from "./measure.ts";
import type { Paths } from "./paths.ts";

export interface Options {
  group?: string;
  runner?: Runner;
}

const NAME = /^[\w.@-]+$/;
const NEXT: Record<State, State> = { on: "off", off: "on", extra: "always", always: "off" };

/** The state `space` moves an item to. */
export const nextState = (env: EnvId, state: State): State =>
  env === "claude" ? NEXT[state] : state === "off" ? "extra" : NEXT[state];

function backup(file: string, paths: Paths) {
  if (!existsSync(file)) return;
  const folder = join(paths.stateDir, "backups");
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const copy = join(folder, `${stamp}-${basename(file)}`);
  copyFileSync(file, copy);
  chmodSync(copy, 0o600);
}

function find(env: EnvId, id: string, paths: Paths) {
  return readInventory(env, paths).items.find((item) => item.id === id);
}

async function setInClaude(item: Item, state: State, paths: Paths, runner: Runner) {
  if (state !== "on" && state !== "off") throw new Error("In claude the state is on or off");
  if (!item.manageable) throw new Error(`${item.id} is read-only`);
  const file = join(paths.claudeDir, "settings.json");
  backup(file, paths);

  if (item.category === "plugin") {
    mkdirSync(paths.stateDir, { recursive: true });
    await runner({
      cmd: ["claude", "plugin", state === "on" ? "enable" : "disable", item.name],
      env: { ...process.env, CLAUDE_CONFIG_DIR: undefined },
      cwd: paths.stateDir,
    });
    return;
  }
  const settings = readJson(file);
  const overrides = { ...settings.skillOverrides };
  const key = item.folder ?? item.name;
  if (state === "off") overrides[key] = "off";
  else delete overrides[key];
  settings.skillOverrides = overrides;
  if (!Object.keys(overrides).length) delete settings.skillOverrides;
  writeJson(file, settings);
}

/** Makes a claude item loadable by cl and returns its id on the cl side. */
function materialize(id: string, paths: Paths): string {
  const [category, name = ""] = id.split(/:(.*)/s);
  if (!NAME.test(name)) throw new Error(`Invalid name: ${name}`);

  if (category === "plugin") {
    if (!find("cl", id, paths)) throw new Error(`Unknown item: ${id}`);
    return id;
  }
  if (category === "skill") {
    const pack = join(paths.clDir, "skill-packs", name);
    if (existsSync(join(pack, "skills", name, "SKILL.md"))) return id;
    const folder = find("claude", id, paths)?.folder ?? name;
    const source = join(paths.claudeDir, "skills", folder);
    if (!existsSync(join(source, "SKILL.md"))) throw new Error(`Unknown item: ${id}`);
    writeJson(join(pack, ".claude-plugin/plugin.json"), { name, version: "0.0.1" });
    mkdirSync(join(pack, "skills"), { recursive: true });
    symlinkSync(source, join(pack, "skills", name));
    return id;
  }
  if (category === "mcp") {
    const folder = join(paths.clDir, "mcp");
    const serversIn = (file: string) => readJson(join(folder, file)).mcpServers ?? {};
    const config = readJson(paths.claudeJson).mcpServers?.[name];
    const own = existsSync(join(folder, `${name}.json`));
    // A cl item is named after its file; a claude server is named after itself.
    if (own && (!config || name in serversIn(`${name}.json`))) return id;
    const owner = listDir(folder).find((file) => file.endsWith(".json") && name in serversIn(file));
    if (owner) return `mcp:${basename(owner, ".json")}`;
    if (!config) throw new Error(`Unknown item: ${id}`);
    const file = own ? `${name}-claude` : name;
    // The server config may carry credentials: owner-only.
    writeJson(join(folder, `${file}.json`), { mcpServers: { [name]: config } }, 0o600);
    return `mcp:${file}`;
  }
  throw new Error(`${id} cannot be managed in cl`);
}

function setInCl(id: string, state: State, paths: Paths, group?: string) {
  if (state === "on") throw new Error("In cl the state is off, extra or always");
  const current = find("cl", id, paths);
  if (current && !current.manageable) throw new Error(`${id} is read-only`);
  if (state === "off" && !current) throw new Error(`Unknown item: ${id}`);

  // An item cl already has keeps its id; only new ones are copied from claude.
  const target = current ? id : materialize(id, paths);
  const name = group ?? target.slice(target.indexOf(":") + 1).split("@")[0]!;
  if (!/^[\w.-]+$/.test(name)) throw new Error(`Invalid extra name: ${name}`);

  const file = join(paths.clDir, "profile.json");
  const profile = readProfile(paths);
  backup(file, paths);
  writeJson(file, withState(profile, target, state as ClState, name, group !== undefined));
}

export async function setState(env: EnvId, id: string, state: State, paths: Paths, options: Options = {}) {
  if (env === "cl") return setInCl(id, state, paths, options.group);
  const item = find("claude", id, paths);
  if (!item) throw new Error(`Unknown item: ${id}`);
  await setInClaude(item, state, paths, options.runner ?? spawnRunner);
}

/** `c` in the interface: offer a claude item to cl as an extra. */
export async function copyToCl(id: string, paths: Paths) {
  const item = find("claude", id, paths);
  if (!item?.copyable) throw new Error(`${id} cannot be copied to cl`);
  const target = materialize(id, paths);
  const current = find("cl", target, paths);
  if (current && current.state !== "off") return `${target} is already in cl (${current.state})`;
  setInCl(target, "extra", paths);
  return `${target} added to cl as an extra`;
}
