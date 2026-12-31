#!/usr/bin/env bun
import { readInventory } from "./adapters/inventory.ts";
import { changesFor, markReviewed } from "./adapters/snapshots.ts";
import { setState } from "./adapters/manage.ts";
import { measure, spawnRunner, type Runner } from "./adapters/measure.ts";
import { pathsFor, type Paths } from "./adapters/paths.ts";
import { formatTokens, LABELS, summarize, totalTokens } from "./domain/summary.ts";
import { CATEGORIES, type EnvId, type Inventory, type State } from "./domain/types.ts";

export interface Context {
  paths: Paths;
  out: (line: string) => void;
  runner?: Runner;
}

const ENVS: EnvId[] = ["claude", "cl"];

const USAGE = `ccenv — see and manage the claude and cl environments

  ccenv status [claude|cl] [--json]   what each environment loads
  ccenv diff [claude|cl] [--review]   what changed since the last review
  ccenv measure <claude|cl> [+extra]  real numbers from /context, no tokens spent
  ccenv set <env> <item> <state> [extra]
                                      claude: on|off  cl: off|extra|always

Run ccenv with no arguments to open the interface.`;

function printSummary(inventory: Inventory, out: Context["out"]) {
  out(`\n${inventory.env}  ${formatTokens(totalTokens(inventory))} tokens on disk`);
  for (const category of CATEGORIES) {
    const { total, loaded, tokens } = summarize(inventory, category);
    out(`  ${LABELS[category].padEnd(9)}${`${loaded}/${total}`.padStart(7)}  ${formatTokens(tokens).padStart(7)}`);
  }
}

function printItems(inventory: Inventory, out: Context["out"]) {
  for (const category of CATEGORIES) {
    const items = inventory.items.filter((item) => item.category === category);
    if (!items.length) continue;
    out(`\n${LABELS[category]}`);
    for (const item of items) {
      const extras = item.extras?.map((name) => `+${name}`).join(" ") ?? "";
      out(`  ${item.state.padEnd(7)}${item.name.padEnd(44)}${formatTokens(item.tokens).padStart(7)}  ${extras}`.trimEnd());
    }
  }
}

function status(args: string[], { paths, out }: Context) {
  const json = args.includes("--json");
  const [env, ...rest] = args.filter((arg) => arg !== "--json");
  if (rest.length || (env && !ENVS.includes(env as EnvId))) return usage(out);

  const inventories = (env ? [env as EnvId] : ENVS).map((id) => readInventory(id, paths));
  if (json) out(JSON.stringify(inventories, null, 2));
  else {
    for (const inventory of inventories) printSummary(inventory, out);
    if (env) printItems(inventories[0]!, out);
    out("\n~ estimated from disk (loaded items only)");
  }
  return 0;
}

function diff(args: string[], { paths, out }: Context) {
  const review = args.includes("--review");
  const [env, ...rest] = args.filter((arg) => arg !== "--review");
  if (rest.length || (env && !ENVS.includes(env as EnvId))) return usage(out);

  for (const id of env ? [env as EnvId] : ENVS) {
    const inventory = readInventory(id, paths);
    const changes = changesFor(inventory, paths);
    out(`\n${id}`);
    if (!changes.size) out("  No changes since last review");
    for (const [itemId, change] of changes) out(`  ${change.toUpperCase().padEnd(8)} ${itemId}`);
    if (review) markReviewed(inventory, paths);
  }
  return 0;
}

async function measureCommand(args: string[], { paths, out, runner = spawnRunner }: Context) {
  const [env, ...rest] = args;
  if (!ENVS.includes(env as EnvId) || rest.some((arg) => !arg.startsWith("+")) || (env === "claude" && rest.length)) {
    return usage(out);
  }
  const result = await measure(env as EnvId, paths, rest.map((arg) => arg.slice(1)), runner);
  out(`${env} ${rest.join(" ")}`.trim() + `  ${formatTokens(result.tokens, false)} / ${formatTokens(result.window, false)}`);
  for (const { name, tokens } of result.categories) out(`  ${name.padEnd(28)}${formatTokens(tokens, false).padStart(8)}`);
  return 0;
}

async function set(args: string[], { paths, out, runner }: Context) {
  const [env, item, state, group, ...rest] = args;
  const states = ["on", "off", "extra", "always"];
  if (!ENVS.includes(env as EnvId) || !item || !states.includes(state ?? "") || rest.length) return usage(out);
  if (group && state !== "extra") return usage(out);
  await setState(env as EnvId, item, state as State, paths, { group, runner });
  out(`${env}: ${item} is ${state}. It applies to the next session.`);
  return 0;
}

function usage(out: Context["out"]) {
  out(USAGE);
  return 2;
}

export async function run(argv: string[], context: Context): Promise<number> {
  const [command, ...args] = argv;
  if (command === "status") return status(args, context);
  if (command === "diff") return diff(args, context);
  if (command === "measure") return measureCommand(args, context);
  if (command === "set") return set(args, context);
  return usage(context.out);
}

if (import.meta.main) {
  try {
    const argv = process.argv.slice(2);
    const paths = pathsFor();
    if (!argv.length && process.stdout.isTTY && process.stdin.isTTY) {
      const [{ render }, { createElement }, { App }] = await Promise.all([
        import("ink"),
        import("react"),
        import("./ui/app.tsx"),
      ]);
      await render(createElement(App, { paths }), { alternateScreen: true }).waitUntilExit();
    } else {
      process.exitCode = await run(argv.length ? argv : ["status"], { paths, out: console.log });
    }
  } catch (error) {
    console.error(`ccenv: ${(error as Error).message}`);
    process.exitCode = 1;
  }
}
