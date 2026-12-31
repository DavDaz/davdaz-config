export type EnvId = "claude" | "cl";
export const CATEGORIES = ["memory", "plugin", "skill", "mcp", "agent", "hook"] as const;
export type Category = (typeof CATEGORIES)[number];
export type State = "on" | "off" | "extra" | "always";

export interface Item {
  /** `category:name`, the same form used in profile.json. */
  id: string;
  category: Category;
  name: string;
  state: State;
  /** Names of the `cl +name` groups that load this item. */
  extras?: string[];
  source: string;
  /** Skill folder: the key Claude Code uses, which may differ from the name. */
  folder?: string;
  version?: string;
  detail?: string;
  /** Estimated tokens added to every session; null when disk cannot tell. */
  tokens: number | null;
  /** Estimated tokens paid when the item is used. */
  onUse?: number;
  hash: string;
  manageable: boolean;
  copyable: boolean;
}

export interface Inventory {
  env: EnvId;
  items: Item[];
}

export const isLoaded = (state: State) => state === "on" || state === "always";
