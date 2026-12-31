import { expect, test } from "bun:test";
import { run } from "../src/cli.ts";
import { fakeHome } from "./fixture.ts";

async function ccenv(paths: ReturnType<typeof fakeHome>, ...args: string[]) {
  const lines: string[] = [];
  const code = await run(args, { paths, out: (line) => lines.push(line) });
  return { code, text: lines.join("\n") };
}

test("status summarizes both environments", async () => {
  const { code, text } = await ccenv(fakeHome(), "status");
  expect(code).toBe(0);
  expect(text).toContain("claude");
  expect(text).toContain("cl");
  expect(text).toMatch(/Plugins\s+2\/3/);
});

test("status of one environment lists its items", async () => {
  const { text } = await ccenv(fakeHome(), "status", "claude");
  expect(text).toMatch(/off\s+solo@other/);
});

test("status --json is machine readable and hides secrets", async () => {
  const { text } = await ccenv(fakeHome(), "status", "--json");
  expect(JSON.parse(text).map((inventory: { env: string }) => inventory.env)).toEqual(["claude", "cl"]);
  expect(text).not.toContain("s3cret");
});

test("unknown commands and environments fail with usage", async () => {
  expect((await ccenv(fakeHome(), "nope")).code).toBe(2);
  expect((await ccenv(fakeHome(), "status", "nope")).code).toBe(2);
});
