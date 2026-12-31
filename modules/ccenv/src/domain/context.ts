import type { Inventory, Item } from "./types.ts";

export interface Row {
  name: string;
  source: string;
  tokens: number;
}

export interface Measurement {
  at: string;
  tokens: number;
  window: number;
  categories: { name: string; tokens: number }[];
  /** Measured tokens by item id. */
  items: Record<string, number>;
  /** Loaded entries with no item on disk: built-ins, connectors. */
  unlisted: Row[];
}

const amount = (text: string) => {
  const [, digits, unit] = /([\d.]+)\s*([km])?/.exec(text) ?? [];
  return Math.round(Number(digits ?? 0) * (unit === "m" ? 1e6 : unit === "k" ? 1e3 : 1));
};

function tables(report: string) {
  const sections: Record<string, string[][]> = {};
  let title = "";
  for (const line of report.split("\n")) {
    if (line.startsWith("### ")) title = line.slice(4).trim();
    else if (line.startsWith("|") && !line.startsWith("|-")) {
      (sections[title] ??= []).push(line.split("|").slice(1, -1).map((cell) => cell.trim()));
    }
  }
  // The first row of each table is its header.
  return Object.fromEntries(Object.entries(sections).map(([name, rows]) => [name, rows.slice(1)]));
}

const pluginNamed = (items: Item[], name: string) =>
  items.find((item) => item.category === "plugin" && item.name.split("@")[0] === name);

export function parseContext(report: string, inventory: Inventory): Measurement {
  const total = /\*\*Tokens:\*\*\s*([\d.]+[km]?)\s*\/\s*([\d.]+[km]?)/.exec(report);
  if (!total) throw new Error(`No context report: ${report.trim().slice(0, 200)}`);

  const result: Measurement = {
    at: new Date().toISOString(),
    tokens: amount(total[1]!),
    window: amount(total[2]!),
    categories: [],
    items: {},
    unlisted: [],
  };
  const byId = new Map(inventory.items.map((item) => [item.id, item]));
  const add = (item: Item | undefined, row: Row) => {
    if (item) result.items[item.id] = (result.items[item.id] ?? 0) + row.tokens;
    else result.unlisted.push(row);
  };
  const sections = tables(report);

  for (const [name, tokens] of sections["Estimated usage by category"] ?? []) {
    result.categories.push({ name: name!, tokens: amount(tokens!) });
  }

  const servers = new Map<string, number>();
  for (const [, server, tokens] of sections["MCP Tools"] ?? []) {
    servers.set(server!, (servers.get(server!) ?? 0) + amount(tokens!));
  }
  for (const [name, tokens] of servers) {
    // cl items are named after their config file, which lists its servers in `detail`.
    const item =
      byId.get(`mcp:${name}`) ??
      inventory.items.find((entry) => entry.category === "mcp" && entry.detail?.split(", ").includes(name)) ??
      pluginNamed(inventory.items, name.split("_")[1] ?? "");
    add(item, { name, source: "MCP", tokens });
  }

  for (const [source, path, tokens] of sections["Memory Files"] ?? []) {
    const item = inventory.items.find(
      (entry) => entry.category === "memory" && path!.endsWith(`/${entry.source}/${entry.name}`),
    );
    add(item, { name: path!, source: source!, tokens: amount(tokens!) });
  }

  for (const [heading, category] of [["Skills", "skill"], ["Custom Agents", "agent"]] as const) {
    for (const [name, source, tokens] of sections[heading] ?? []) {
      const plugin = /^Plugin \((.+)\)$/.exec(source!)?.[1];
      const short = name!.slice(name!.indexOf(":") + 1);
      const item = plugin
        ? (pluginNamed(inventory.items, plugin) ?? byId.get(`${category}:${plugin}`))
        : source === "Built-in"
          ? undefined
          : byId.get(`${category}:${short}`);
      add(item, { name: name!, source: source!, tokens: amount(tokens!) });
    }
  }
  return result;
}
