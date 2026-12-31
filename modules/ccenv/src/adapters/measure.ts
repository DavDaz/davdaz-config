import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { parseContext, type Measurement } from "../domain/context.ts";
import type { EnvId } from "../domain/types.ts";
import { readJson, writeJson } from "./files.ts";
import { readInventory } from "./inventory.ts";
import { launchPlan } from "./launch.ts";
import type { Paths } from "./paths.ts";

export interface Command {
  cmd: string[];
  env: Record<string, string | undefined>;
  cwd: string;
}

export type Runner = (command: Command) => Promise<string>;

export function measureCommand(env: EnvId, paths: Paths, extras: string[] = []): Command {
  const cmd = ["claude", "-p", "/context", "--no-session-persistence", "--settings", '{"disableAllHooks":true}'];
  const variables: Command["env"] = { ...process.env, CLAUDE_CONFIG_DIR: undefined };
  if (env === "cl") {
    const { mcp, dirs } = launchPlan(paths, extras);
    variables.CLAUDE_CONFIG_DIR = paths.clDir;
    variables.ENABLE_CLAUDEAI_MCP_SERVERS = "false";
    if (mcp.length) cmd.push("--mcp-config", ...mcp);
    cmd.push("--strict-mcp-config", ...dirs.flatMap((dir) => ["--plugin-dir", dir]));
  }
  // A neutral directory keeps project files out of the numbers.
  return { cmd, env: variables, cwd: paths.stateDir };
}

export const spawnRunner: Runner = async ({ cmd, env, cwd }) => {
  const child = Bun.spawn(cmd, { env, cwd, stdin: "ignore", stdout: "pipe", stderr: "pipe", timeout: 120_000 });
  const [out, errors, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  if (code !== 0) throw new Error(`claude exited with ${code}: ${(errors || out).trim().slice(0, 300)}`);
  return out;
};

const fileFor = (env: EnvId, paths: Paths) => join(paths.stateDir, `measure-${env}.json`);

export const readMeasurement = (env: EnvId, paths: Paths) =>
  readJson<Measurement | null>(fileFor(env, paths), null);

export async function measure(env: EnvId, paths: Paths, extras: string[] = [], runner: Runner = spawnRunner) {
  mkdirSync(paths.stateDir, { recursive: true });
  const report = await runner(measureCommand(env, paths, extras));
  const result = parseContext(report, readInventory(env, paths));
  // Only the default launch is remembered; extras are one-off questions.
  if (!extras.length) writeJson(fileFor(env, paths), result);
  return result;
}
