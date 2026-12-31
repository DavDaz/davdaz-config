import { expect, test } from "bun:test";
import { lstatSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { readInventory } from "../src/adapters/inventory.ts";
import { launchPlan } from "../src/adapters/launch.ts";
import { copyToCl, setState } from "../src/adapters/manage.ts";
import type { Command } from "../src/adapters/measure.ts";
import { fakeHome, write } from "./fixture.ts";

const json = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const stateIn = (env: "claude" | "cl", id: string, paths: ReturnType<typeof fakeHome>) =>
  readInventory(env, paths).items.find((item) => item.id === id)?.state;

test("turning a claude skill off and on only touches skillOverrides", async () => {
  const paths = fakeHome();
  const settings = join(paths.claudeDir, "settings.json");
  const before = json(settings);

  await setState("claude", "skill:review", "off", paths);
  expect(json(settings)).toEqual({ ...before, skillOverrides: { muted: "off", review: "off" } });
  await setState("claude", "skill:review", "on", paths);
  expect(json(settings)).toEqual(before);
  expect(readdirSync(join(paths.stateDir, "backups")).length).toBeGreaterThan(0);
});

test("claude plugins are switched through the claude CLI", async () => {
  const commands: string[][] = [];
  const runner = async ({ cmd, env }: Command) => {
    expect(env.CLAUDE_CONFIG_DIR).toBeUndefined();
    commands.push(cmd);
    return "";
  };
  await setState("claude", "plugin:alpha@acme", "off", fakeHome(), { runner });
  expect(commands).toEqual([["claude", "plugin", "disable", "alpha@acme"]]);
});

test("read-only items and states from the wrong environment are refused", async () => {
  const paths = fakeHome();
  expect(setState("claude", "skill:pdf", "off", paths)).rejects.toThrow("read-only");
  expect(setState("claude", "skill:review", "extra", paths)).rejects.toThrow("on or off");
  expect(setState("cl", "skill:review", "on", paths)).rejects.toThrow("off, extra or always");
  expect(setState("cl", "skill:nope", "always", paths)).rejects.toThrow("Unknown item");
  expect(setState("cl", "skill:review", "extra", paths, { group: "bad name" })).rejects.toThrow("Invalid");
});

test("a skill goes to cl as a linked pack, extra first, then always, then off", async () => {
  const paths = fakeHome();
  await copyToCl("skill:review", paths);
  const pack = join(paths.clDir, "skill-packs/review");
  expect(lstatSync(join(pack, "skills/review")).isSymbolicLink()).toBe(true);
  expect(stateIn("cl", "skill:review", paths)).toBe("extra");
  expect(launchPlan(paths).dirs).toEqual([]);
  expect(launchPlan(paths, ["review"]).dirs).toEqual([pack]);

  await setState("cl", "skill:review", "always", paths);
  expect(launchPlan(paths).dirs).toEqual([pack]);
  await setState("cl", "skill:review", "off", paths);
  expect(stateIn("cl", "skill:review", paths)).toBe("off");
  expect(() => launchPlan(paths, ["review"])).toThrow("Unknown extra");
});

test("removing one plugin from a wildcard group keeps the others", async () => {
  const paths = fakeHome();
  write(join(paths.clDir, "profile.json"), { note: "keep me", always: ["mcp:engram"], extras: { acme: ["plugin:*@acme"] } });

  await setState("cl", "plugin:beta@acme", "off", paths);
  expect(stateIn("cl", "plugin:beta@acme", paths)).toBe("off");
  expect(stateIn("cl", "plugin:alpha@acme", paths)).toBe("extra");
  expect(json(join(paths.clDir, "profile.json")).note).toBe("keep me");
  await setState("cl", "plugin:beta@acme", "extra", paths);
  expect(json(join(paths.clDir, "profile.json")).extras).toEqual({ acme: ["plugin:*@acme"] });
});

test("copying a server reuses cl's file for it, or writes a private one", async () => {
  const paths = fakeHome();
  await copyToCl("mcp:context7", paths);
  expect(readdirSync(join(paths.clDir, "mcp")).sort()).toEqual(["docs.json", "engram.json"]);

  await copyToCl("mcp:remote", paths);
  const file = join(paths.clDir, "mcp/remote.json");
  expect(statSync(file).mode & 0o777).toBe(0o600);
  expect(json(file).mcpServers.remote.headers.Authorization).toBe("s3cret-header");
  expect(stateIn("cl", "mcp:remote", paths)).toBe("extra");
});
