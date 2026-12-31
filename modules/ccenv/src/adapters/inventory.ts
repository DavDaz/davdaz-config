import { existsSync } from "node:fs";
import { basename, join } from "node:path";
import { DEFAULT_PROFILE, stateOf, type Profile } from "../domain/profile.ts";
import { estimate, frontmatter, listingTokens } from "../domain/tokens.ts";
import type { EnvId, Inventory, Item, State } from "../domain/types.ts";
import { isDirectory, listDir, markdownFiles, readJson, readText } from "./files.ts";
import type { Paths } from "./paths.ts";

const hashOf = (...parts: unknown[]) => Bun.hash(JSON.stringify(parts)).toString(36);

function item(base: Omit<Item, "id" | "hash" | "manageable" | "copyable"> & Partial<Item>): Item {
  return {
    id: `${base.category}:${base.name}`,
    hash: hashOf(base.version, base.detail, base.tokens),
    manageable: false,
    copyable: false,
    ...base,
  };
}

export function readProfile(paths: Paths): Profile {
  const profile = readJson<Partial<Profile>>(join(paths.clDir, "profile.json"), DEFAULT_PROFILE);
  return { ...profile, always: profile.always ?? [], extras: profile.extras ?? {} };
}

export interface InstalledPlugin {
  id: string;
  scope: string;
  version?: string;
  installPath: string;
}

export function installedPlugins(configDir: string): InstalledPlugin[] {
  const file = readJson(join(configDir, "plugins/installed_plugins.json"));
  return Object.entries<InstalledPlugin[]>(file.plugins ?? {}).flatMap(([id, records]) => {
    const record = records.find((entry) => entry.scope === "user") ?? records[0];
    return record ? [{ ...record, id }] : [];
  });
}

/** Skill folders (following links) directly under `root`. */
const skillDirs = (root: string) =>
  listDir(root)
    .filter((name) => name !== "synced" && name !== "_shared")
    .map((name) => ({ dir: join(root, name), folder: name }))
    .filter(({ dir }) => existsSync(join(dir, "SKILL.md")));

function skillItem(dir: string, folder: string, extra: Pick<Item, "state" | "source"> & Partial<Item>): Item {
  const text = readText(join(dir, "SKILL.md"));
  const meta = frontmatter(text);
  const name = meta.name ?? folder;
  return item({
    category: "skill",
    name,
    folder,
    detail: meta.description,
    tokens: listingTokens(name, meta.description),
    onUse: estimate(text),
    hash: hashOf(text),
    ...extra,
  });
}

const syncedSkills = (configDir: string, state: (name: string) => State) => {
  const root = join(configDir, "skills/synced");
  return listDir(root)
    .filter((bucket) => isDirectory(join(root, bucket)))
    .flatMap((bucket) => skillDirs(join(root, bucket)))
    .map(({ dir, folder }) => skillItem(dir, folder, { state: state(folder), source: "claude.ai sync" }));
};

function pluginItem(plugin: InstalledPlugin, extra: Pick<Item, "state"> & Partial<Item>): Item {
  const root = plugin.installPath;
  const manifest = readJson(join(root, ".claude-plugin/plugin.json"));
  const skills = skillDirs(join(root, "skills")).map(({ dir }) => readText(join(dir, "SKILL.md")));
  const docs = ["commands", "agents"].flatMap((folder) =>
    markdownFiles(join(root, folder)).map((file) => readText(join(root, folder, file))),
  );
  const hooks = readJson(join(root, "hooks/hooks.json")).hooks ?? {};
  const servers = Object.keys(readJson(join(root, ".mcp.json")).mcpServers ?? manifest.mcpServers ?? {});
  const all = [...skills, ...docs];
  const listing = all.reduce((sum, text) => {
    const meta = frontmatter(text);
    return sum + listingTokens(meta.name ?? "", meta.description);
  }, 0);
  const counts = [
    `${skills.length} skill${skills.length === 1 ? "" : "s"}`,
    `${Object.keys(hooks).length} hook${Object.keys(hooks).length === 1 ? "" : "s"}`,
    ...(servers.length ? [`${servers.length} mcp`] : []),
  ];
  return item({
    category: "plugin",
    name: plugin.id,
    version: plugin.version ?? manifest.version,
    detail: counts.join(" · "),
    tokens: listing,
    onUse: estimate(all.join("")),
    hash: hashOf(plugin.version, all, hooks, servers),
    source: plugin.id.split("@")[1] ?? "local",
    ...extra,
  });
}

function memoryItems(configDir: string, state: State): Item[] {
  const rules = markdownFiles(join(configDir, "rules")).map((file) => join("rules", file));
  return ["CLAUDE.md", ...rules]
    .filter((file) => existsSync(join(configDir, file)))
    .map((file) => {
      const text = readText(join(configDir, file));
      return item({
        category: "memory",
        name: file,
        state,
        source: basename(configDir),
        tokens: estimate(text),
        hash: hashOf(text),
      });
    });
}

const agentItems = (configDir: string, state: State) =>
  markdownFiles(join(configDir, "agents")).map((file) => {
    const text = readText(join(configDir, "agents", file));
    const meta = frontmatter(text);
    const name = meta.name ?? basename(file, ".md");
    return item({
      category: "agent",
      name,
      state,
      source: "user",
      detail: meta.description,
      tokens: listingTokens(name, meta.description),
      onUse: estimate(text),
      hash: hashOf(text),
    });
  });

/** Only the program or host: assignments, arguments and queries may carry credentials. */
function hookSummary(command: string) {
  if (/^https?:/.test(command)) return URL.canParse(command) ? new URL(command).host : "http";
  // Quoted values may hold spaces, so assignments are removed whole.
  const rest = command.trim().replace(/^(?:[A-Za-z_]\w*=(?:"[^"]*"|'[^']*'|[^\s"'$`]*)\s+)+/, "");
  const [, double, single, bare] = /^(?:"([^"]*)"|'([^']*)'|(\S+))/.exec(rest) ?? [];
  const program = double ?? single ?? bare ?? "";
  // Anything that is not clearly a program path is not worth the risk of showing.
  return /[=$`?]/.test(program) ? "command" : basename(program);
}

function hookItems(settings: Record<string, any>, state: State): Item[] {
  return Object.entries<any[]>(settings.hooks ?? {}).flatMap(([event, groups]) =>
    groups
      .flatMap((group) => group.hooks ?? [])
      .map((hook, index) => {
        const command = String(hook.command ?? hook.url ?? hook.type);
        return item({
          category: "hook",
          name: `${event}:${index + 1}`,
          state,
          source: "settings.json",
          detail: hookSummary(command),
          tokens: null,
          hash: hashOf(command),
        });
      }),
  );
}

/** Safe description of an MCP server: never arguments, env or headers. */
function serverSummary(config: Record<string, any>) {
  let target = basename(String(config.command ?? ""));
  if (config.url) target = URL.canParse(config.url) ? new URL(config.url).host : "remote";
  return `${config.type ?? (config.url ? "http" : "stdio")} · ${target}`;
}

const serverShape = (config: Record<string, any>) => [
  config.type,
  config.command,
  config.url,
  config.args,
  Object.keys(config.env ?? {}),
  Object.keys(config.headers ?? {}),
];

function claudeInventory(paths: Paths): Item[] {
  const { claudeDir } = paths;
  const settings = readJson(join(claudeDir, "settings.json"));
  const skillState = (name: string): State => (settings.skillOverrides?.[name] === "off" ? "off" : "on");

  const plugins = installedPlugins(claudeDir).map((plugin) =>
    pluginItem(plugin, {
      state: settings.enabledPlugins?.[plugin.id] === true ? "on" : "off",
      manageable: plugin.scope === "user",
      copyable: true,
    }),
  );
  const skillsRoot = join(claudeDir, "skills");
  const skills = skillDirs(skillsRoot).map(({ dir, folder }) =>
    skillItem(dir, folder, { state: skillState(folder), source: "user", manageable: true, copyable: true }),
  );
  const commands = markdownFiles(join(claudeDir, "commands")).map((file) => {
    const text = readText(join(claudeDir, "commands", file));
    const meta = frontmatter(text);
    const name = basename(file, ".md");
    return item({
      category: "skill",
      name,
      state: "on",
      source: "command",
      detail: meta.description,
      tokens: listingTokens(name, meta.description),
      hash: hashOf(text),
    });
  });
  const declared = Object.entries<any>(readJson(paths.claudeJson).mcpServers ?? {});
  const servers = declared.sort(([a], [b]) => a.localeCompare(b)).map(([name, config]) =>
    item({
      category: "mcp",
      name,
      state: "on",
      source: "user",
      detail: serverSummary(config),
      tokens: null,
      hash: hashOf(serverShape(config)),
      copyable: true,
    }),
  );

  return [
    ...memoryItems(claudeDir, "on"),
    ...plugins,
    ...skills,
    ...commands,
    ...syncedSkills(claudeDir, skillState),
    ...servers,
    ...agentItems(claudeDir, "on"),
    ...hookItems(settings, "on"),
  ];
}

function clInventory(paths: Paths): Item[] {
  const { clDir, claudeDir } = paths;
  const settings = readJson(join(clDir, "settings.json"));
  const profile = readProfile(paths);
  const chosen = (id: string) => ({ ...stateOf(profile, id), manageable: true });

  const ownPlugins = installedPlugins(clDir).map((plugin) =>
    pluginItem(plugin, { state: settings.enabledPlugins?.[plugin.id] === true ? "always" : "off" }),
  );
  const borrowed = installedPlugins(claudeDir)
    .filter((plugin) => !ownPlugins.some((own) => own.name === plugin.id))
    .map((plugin) => pluginItem(plugin, chosen(`plugin:${plugin.id}`)));

  const packsRoot = join(clDir, "skill-packs");
  const packs = listDir(packsRoot).flatMap((pack) =>
    skillDirs(join(packsRoot, pack, "skills")).map(({ dir, folder }) =>
      skillItem(dir, folder, { source: "pack", ...chosen(`skill:${pack}`), name: pack, id: `skill:${pack}` }),
    ),
  );
  const own = skillDirs(join(clDir, "skills")).map(({ dir, folder }) =>
    skillItem(dir, folder, { state: "always", source: "user" }),
  );

  const servers = listDir(join(clDir, "mcp"))
    .filter((file) => file.endsWith(".json"))
    .map((file) => {
      const configs = readJson(join(clDir, "mcp", file)).mcpServers ?? {};
      const name = basename(file, ".json");
      return item({
        category: "mcp",
        name,
        source: "mcp/" + file,
        detail: Object.keys(configs).join(", "),
        tokens: null,
        hash: hashOf(Object.entries<any>(configs).map(([server, config]) => [server, serverShape(config)])),
        ...chosen(`mcp:${name}`),
      });
    });

  return [
    ...memoryItems(clDir, "always"),
    ...ownPlugins,
    ...borrowed,
    ...packs,
    ...own,
    ...syncedSkills(clDir, (name) => (settings.skillOverrides?.[name] === "off" ? "off" : "always")),
    ...servers,
    ...agentItems(clDir, "always"),
    ...hookItems(settings, "always"),
  ];
}

export const readInventory = (env: EnvId, paths: Paths): Inventory => ({
  env,
  items: env === "claude" ? claudeInventory(paths) : clInventory(paths),
});
