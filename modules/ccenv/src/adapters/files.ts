import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const readText = (path: string) => (existsSync(path) ? readFileSync(path, "utf8") : "");

/** A missing file is an empty object; a broken one is an error worth seeing. */
export function readJson<T = Record<string, any>>(path: string, fallback = {} as T): T {
  if (!existsSync(path)) return fallback;
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch {
    // The parser message may quote file content, which can hold secrets.
    throw new Error(`Invalid JSON: ${path}`);
  }
}

export const listDir = (path: string) =>
  existsSync(path) ? readdirSync(path).filter((name) => !name.startsWith(".")).sort() : [];

export const isDirectory = (path: string) => existsSync(path) && statSync(path).isDirectory();

/** Every `.md` under a directory, as paths relative to it. */
export const markdownFiles = (root: string): string[] =>
  listDir(root).flatMap((name) => {
    const path = join(root, name);
    if (isDirectory(path)) return markdownFiles(path).map((child) => join(name, child));
    return name.endsWith(".md") ? [name] : [];
  });

/** Atomic write: readers see the old file or the new one, never half of it. */
export function writeText(path: string, content: string, mode?: number) {
  mkdirSync(dirname(path), { recursive: true });
  // Write through symlinks so a linked config stays linked.
  const target = existsSync(path) ? realpathSync(path) : path;
  const temporary = `${target}.tmp-${process.pid}`;
  writeFileSync(temporary, content, { mode: mode ?? (existsSync(target) ? statSync(target).mode : 0o600) });
  renameSync(temporary, target);
}

export const writeJson = (path: string, data: unknown, mode?: number) =>
  writeText(path, JSON.stringify(data, null, 2) + "\n", mode);
