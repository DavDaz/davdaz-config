import type { State } from "./types.ts";

/** What `cl` loads. Entries are item ids; `*` is a wildcard and `!id` excludes one. */
export interface Profile {
  always: string[];
  extras: Record<string, string[]>;
}

/** Mirrors the fallback inside shell/cl.fish. */
export const DEFAULT_PROFILE: Profile = {
  always: ["mcp:engram"],
  extras: {
    renab: ["plugin:*@mides-renab"],
    aws: ["mcp:aws"],
    docs: ["mcp:docs"],
    code: ["mcp:code"],
  },
};

export function matches(pattern: string, id: string) {
  const source = pattern.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*");
  return new RegExp(`^${source}$`).test(id);
}

export const covers = (refs: string[], id: string) =>
  !refs.includes(`!${id}`) && refs.some((ref) => !ref.startsWith("!") && matches(ref, id));

export function stateOf(profile: Profile, id: string): { state: State; extras?: string[] } {
  const extras = Object.keys(profile.extras).filter((name) => covers(profile.extras[name]!, id));
  if (covers(profile.always, id)) return { state: "always", ...(extras.length && { extras }) };
  return extras.length ? { state: "extra", extras } : { state: "off" };
}

export type ClState = "off" | "extra" | "always";

const hasMatch = (refs: string[], id: string) => refs.some((ref) => !ref.startsWith("!") && matches(ref, id));
const include = (refs: string[], id: string) => {
  const kept = refs.filter((ref) => ref !== `!${id}`);
  return hasMatch(kept, id) ? kept : [...kept, id];
};
/** Wildcards stay, so an excluded item needs an explicit `!id`. */
const exclude = (refs: string[], id: string) => {
  const kept = refs.filter((ref) => ref !== id && ref !== `!${id}`);
  return hasMatch(kept, id) ? [...kept, `!${id}`] : kept;
};

/** Returns a new profile with `id` in the requested state; other keys survive. */
export function withState(profile: Profile, id: string, state: ClState, group: string, explicit = false): Profile {
  let always = profile.always;
  const extras = { ...profile.extras };
  const groups = Object.keys(extras).filter((name) => hasMatch(extras[name]!, id));

  if (state === "always") always = include(always, id);
  else {
    always = exclude(always, id);
    if (state === "off") {
      for (const name of groups) {
        extras[name] = exclude(extras[name]!, id);
        // Built-in extras stay, even empty, so `cl +aws` never starts failing.
        const unused = extras[name]!.every((ref) => ref.startsWith("!"));
        if (unused && !(name in DEFAULT_PROFILE.extras)) delete extras[name];
      }
    } else {
      const covered = groups.some((name) => covers(extras[name]!, id));
      let targets = groups.length ? groups : [group];
      if (explicit) targets = [group];
      else if (covered) targets = [];
      for (const name of targets) extras[name] = include(extras[name] ?? [], id);
    }
  }
  return { ...profile, always, extras };
}
