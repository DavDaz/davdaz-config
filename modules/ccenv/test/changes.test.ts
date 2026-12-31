import { expect, test } from "bun:test";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { run } from "../src/cli.ts";
import { fakeHome, skillFile, write } from "./fixture.ts";

async function ccenv(paths: ReturnType<typeof fakeHome>, ...args: string[]) {
  const lines: string[] = [];
  await run(args, { paths, out: (line) => lines.push(line) });
  return lines.join("\n");
}

test("the first run records a baseline with no changes", async () => {
  expect(await ccenv(fakeHome(), "diff")).toContain("No changes");
});

test("diff reports added, updated and removed items until reviewed", async () => {
  const paths = fakeHome();
  await ccenv(paths, "diff");
  write(join(paths.claudeDir, "skills/fresh/SKILL.md"), skillFile("fresh", "New one."));
  write(join(paths.claudeDir, "skills/review/SKILL.md"), skillFile("review", "Changed."));
  rmSync(join(paths.claudeDir, "agents/judge.md"));

  const report = await ccenv(paths, "diff", "claude");
  expect(report).toMatch(/NEW\s+skill:fresh/);
  expect(report).toMatch(/UPDATED\s+skill:review/);
  expect(report).toMatch(/REMOVED\s+agent:judge/);
  // Looking is not reviewing.
  expect(await ccenv(paths, "diff", "claude")).toContain("skill:fresh");

  await ccenv(paths, "diff", "claude", "--review");
  expect(await ccenv(paths, "diff", "claude")).toContain("No changes");
});

test("a state change made outside the tool counts as an update", async () => {
  const paths = fakeHome();
  await ccenv(paths, "diff");
  write(join(paths.claudeDir, "settings.json"), { enabledPlugins: { "alpha@acme": true, "beta@acme": false } });
  expect(await ccenv(paths, "diff", "claude")).toMatch(/UPDATED\s+plugin:beta@acme/);
});
