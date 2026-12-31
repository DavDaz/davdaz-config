import { join } from "node:path";
import { covers } from "../domain/profile.ts";
import { installedPlugins, readProfile } from "./inventory.ts";
import type { Paths } from "./paths.ts";

/** What `cl +extras` loads. Mirrors shell/cl.fish. */
export function launchPlan(paths: Paths, extras: string[] = []) {
  const profile = readProfile(paths);
  const unknown = extras.filter((name) => !(name in profile.extras));
  if (unknown.length) throw new Error(`Unknown extra: ${unknown.map((name) => "+" + name).join(" ")}`);

  const plugins = installedPlugins(paths.claudeDir);
  const mcp: string[] = [];
  const dirs: string[] = [];
  for (const refs of [profile.always, ...extras.map((name) => profile.extras[name]!)]) {
    for (const ref of refs.filter((entry) => !entry.startsWith("!"))) {
      const [kind, name = ""] = ref.split(/:(.*)/s);
      if (kind === "mcp" && covers(refs, ref)) mcp.push(join(paths.clDir, "mcp", `${name}.json`));
      if (kind === "skill" && covers(refs, ref)) dirs.push(join(paths.clDir, "skill-packs", name));
      if (kind === "plugin") {
        dirs.push(...plugins.filter((plugin) => covers(refs, `plugin:${plugin.id}`)
          && covers([ref], `plugin:${plugin.id}`)).map((plugin) => plugin.installPath));
      }
    }
  }
  return { mcp: [...new Set(mcp)], dirs: [...new Set(dirs)] };
}
