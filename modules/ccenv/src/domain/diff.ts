import type { Inventory } from "./types.ts";

export type Change = "new" | "updated" | "removed";
export type Snapshot = Record<string, string>;

export const snapshotOf = (inventory: Inventory): Snapshot =>
  Object.fromEntries(inventory.items.map((item) => [item.id, `${item.state}:${item.hash}`]));

export function compare(before: Snapshot, after: Snapshot) {
  const changes = new Map<string, Change>();
  for (const [id, signature] of Object.entries(after)) {
    if (!(id in before)) changes.set(id, "new");
    else if (before[id] !== signature) changes.set(id, "updated");
  }
  for (const id of Object.keys(before)) if (!(id in after)) changes.set(id, "removed");
  return changes;
}
