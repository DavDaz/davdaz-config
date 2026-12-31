import { expect, test } from "bun:test";
import { readFileSync, statSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { readInventory } from "../src/adapters/inventory.ts";
import { copyToCl, setState } from "../src/adapters/manage.ts";
import { launchPlan } from "../src/adapters/launch.ts";
import { fakeHome, skillFile, write } from "./fixture.ts";

const json = (path: string) => JSON.parse(readFileSync(path, "utf8"));

test("hook details never carry assignments or query strings", () => {
  const paths = fakeHome();
  write(join(paths.claudeDir, "settings.json"), {
    hooks: {
      Stop: [{ hooks: [{ command: "API_KEY=s3cret-a /bin/notify.sh" }, { url: "https://h.example/x?token=s3cret-b" }] }],
    },
  });
  const hooks = readInventory("claude", paths).items.filter((item) => item.category === "hook");
  expect(hooks.map((hook) => hook.detail)).toEqual(["notify.sh", "h.example"]);
});

test("a skill is switched by its folder even when its name differs", async () => {
  const paths = fakeHome();
  write(join(paths.claudeDir, "skills/my-dir/SKILL.md"), skillFile("pretty", "Mismatch."));
  await setState("claude", "skill:pretty", "off", paths);
  expect(json(join(paths.claudeDir, "settings.json")).skillOverrides["my-dir"]).toBe("off");
  expect(readInventory("claude", paths).items.find((item) => item.id === "skill:pretty")?.state).toBe("off");
  await copyToCl("skill:pretty", paths);
  expect(readFileSync(join(paths.clDir, "skill-packs/pretty/skills/pretty/SKILL.md"), "utf8")).toContain("Mismatch");
});

test("turning a server off keeps the built-in extra working", async () => {
  const paths = fakeHome();
  await setState("cl", "mcp:docs", "off", paths);
  expect(launchPlan(paths, ["docs"]).mcp).toEqual([join(paths.clDir, "mcp/engram.json")]);
});

test("an explicit extra name is honored", async () => {
  const paths = fakeHome();
  await setState("cl", "skill:review", "extra", paths, { group: "a" });
  await setState("cl", "skill:review", "extra", paths, { group: "b" });
  expect(launchPlan(paths, ["b"]).dirs).toHaveLength(1);
});

test("an exclusion in another group survives", async () => {
  const paths = fakeHome();
  write(join(paths.clDir, "profile.json"), {
    always: [],
    extras: { a: ["plugin:*@acme"], b: ["plugin:*@acme", "!plugin:beta@acme"] },
  });
  await setState("cl", "plugin:beta@acme", "extra", paths);
  expect(json(join(paths.clDir, "profile.json")).extras.b).toContain("!plugin:beta@acme");
});

test("partial profiles, unknown items, name clashes and backup modes", async () => {
  const paths = fakeHome();
  write(join(paths.clDir, "profile.json"), { always: ["mcp:engram"] });
  expect(launchPlan(paths).mcp).toHaveLength(1);
  expect(setState("cl", "mcp:typo", "off", paths)).rejects.toThrow("Unknown item");

  write(join(paths.claudeJson), { mcpServers: { docs: { command: "other" } } });
  await copyToCl("mcp:docs", paths);
  expect(json(join(paths.clDir, "mcp/docs-claude.json")).mcpServers.docs.command).toBe("other");

  await setState("claude", "skill:review", "off", paths);
  const folder = join(paths.stateDir, "backups");
  for (const file of readdirSync(folder)) expect(statSync(join(folder, file)).mode & 0o777).toBe(0o600);
});

test("quoted assignments in hooks stay hidden", () => {
  const paths = fakeHome();
  const commands = [`TOKEN="Bearer s3cret-c" /bin/notify.sh`, `A=1 KEY='a s3cret-d' notify.sh`, `KEY=$(echo s3cret-e x) notify.sh`];
  write(join(paths.claudeDir, "settings.json"), { hooks: { Stop: [{ hooks: commands.map((command) => ({ command })) }] } });
  const details = readInventory("claude", paths).items.filter((item) => item.category === "hook").map((item) => item.detail);
  expect(details).toEqual(["notify.sh", "notify.sh", "command"]);
});

test("setting an existing cl item never redirects to another one", async () => {
  const paths = fakeHome();
  write(paths.claudeJson, { mcpServers: { docs: { command: "other" } } });
  await setState("cl", "mcp:docs", "always", paths);
  expect(readInventory("cl", paths).items.find((item) => item.id === "mcp:docs")?.state).toBe("always");
  expect(readdirSync(join(paths.clDir, "mcp")).sort()).toEqual(["docs.json", "engram.json"]);
});
