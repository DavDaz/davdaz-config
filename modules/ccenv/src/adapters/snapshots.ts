import { existsSync } from "node:fs";
import { join } from "node:path";
import { compare, snapshotOf, type Snapshot } from "../domain/diff.ts";
import type { EnvId, Inventory } from "../domain/types.ts";
import { readJson, writeJson } from "./files.ts";
import type { Paths } from "./paths.ts";

const fileFor = (env: EnvId, paths: Paths) => join(paths.stateDir, `snapshot-${env}.json`);

export const markReviewed = (inventory: Inventory, paths: Paths) =>
  writeJson(fileFor(inventory.env, paths), snapshotOf(inventory));

/** The first look at an environment becomes its baseline. */
export function changesFor(inventory: Inventory, paths: Paths) {
  const file = fileFor(inventory.env, paths);
  if (!existsSync(file)) markReviewed(inventory, paths);
  return compare(readJson<Snapshot>(file), snapshotOf(inventory));
}
