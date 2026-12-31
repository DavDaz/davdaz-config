/** Claude Code truncates each listing entry at this length. */
const LISTING_CAP = 1536;

export const estimate = (text: string | number) =>
  Math.ceil((typeof text === "number" ? text : text.length) / 4);

export interface Frontmatter {
  name?: string;
  description: string;
}

export function frontmatter(markdown: string): Frontmatter {
  const block = /^---\r?\n([\s\S]*?)\r?\n---/.exec(markdown)?.[1] ?? "";
  let data: Record<string, unknown> = {};
  try {
    data = (Bun.YAML.parse(block) as Record<string, unknown> | null) ?? {};
  } catch {
    // Unquoted colons are common in skill descriptions; read the lines directly.
    for (const [, key, value] of block.matchAll(/^([\w-]+):[ \t]*(.*)$/gm)) data[key!] = value;
  }
  const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  return {
    name: text(data.name) || undefined,
    description: [text(data.description), text(data.when_to_use)].filter(Boolean).join(" "),
  };
}

export const listingTokens = (name: string, description: string) =>
  estimate(name + description.slice(0, LISTING_CAP));
