import { expect, test } from "bun:test";
import { readInventory } from "../src/adapters/inventory.ts";
import { fakeHome } from "./fixture.ts";

const byId = (env: "claude" | "cl", paths = fakeHome()) =>
  new Map(readInventory(env, paths).items.map((item) => [item.id, item]));

test("claude lists every category with its state", () => {
  const items = byId("claude");
  expect(items.get("plugin:alpha@acme")?.state).toBe("on");
  expect(items.get("plugin:solo@other")?.state).toBe("off");
  expect(items.get("skill:review")?.state).toBe("on");
  expect(items.get("skill:muted")?.state).toBe("off");
  expect(items.get("skill:linked")?.state).toBe("on");
  expect(items.get("skill:pdf")?.source).toBe("claude.ai sync");
  expect(items.get("skill:pdf")?.manageable).toBe(false);
  expect([...items.keys()].filter((id) => id.startsWith("mcp:"))).toEqual(["mcp:context7", "mcp:engram", "mcp:remote"]);
  expect(items.has("agent:judge")).toBe(true);
  expect(items.has("hook:SessionStart:1")).toBe(true);
});

test("skills weigh only their listing, the body counts on use", () => {
  const review = byId("claude").get("skill:review")!;
  expect(review.tokens).toBeLessThan(20);
  expect(review.onUse).toBeGreaterThan(1000);
});

test("memory weighs the whole file", () => {
  expect(byId("claude").get("memory:CLAUDE.md")?.tokens).toBe(100);
});

test("cl shows loaded servers and marks the rest as extras", () => {
  const items = byId("cl");
  expect(items.get("mcp:engram")?.state).toBe("always");
  expect(items.get("mcp:docs")).toMatchObject({ state: "extra", extras: ["docs"], detail: "context7" });
  expect(items.get("plugin:alpha@acme")?.state).toBe("off");
});

test("secrets never appear in the inventory", () => {
  const paths = fakeHome();
  const dump = JSON.stringify([readInventory("claude", paths), readInventory("cl", paths)]);
  expect(dump).not.toContain("s3cret");
});
