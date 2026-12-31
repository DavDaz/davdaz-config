import { isLoaded, type Category, type Inventory } from "./types.ts";

export const LABELS: Record<Category, string> = {
  memory: "Memory",
  plugin: "Plugins",
  skill: "Skills",
  mcp: "MCP",
  agent: "Agents",
  hook: "Hooks",
};

export function summarize(inventory: Inventory, category: Category) {
  const all = inventory.items.filter((item) => item.category === category);
  const loaded = all.filter((item) => isLoaded(item.state));
  const weighed = loaded.filter((item) => item.tokens !== null);
  return {
    total: all.length,
    loaded: loaded.length,
    tokens: weighed.length ? weighed.reduce((sum, item) => sum + item.tokens!, 0) : null,
  };
}

export const totalTokens = (inventory: Inventory) =>
  inventory.items.reduce((sum, item) => sum + (isLoaded(item.state) ? (item.tokens ?? 0) : 0), 0);

export function formatTokens(tokens: number | null | undefined, estimated = true) {
  if (tokens === null || tokens === undefined) return "—";
  const value = tokens < 1000 ? String(tokens) : `${(tokens / 1000).toFixed(1)}k`;
  return estimated ? `~${value}` : value;
}
