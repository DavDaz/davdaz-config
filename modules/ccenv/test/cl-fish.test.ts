import { expect, test } from "bun:test";
import { chmodSync } from "node:fs";
import { join } from "node:path";
import { launchPlan } from "../src/adapters/launch.ts";
import { fakeHome, write } from "./fixture.ts";

const script = join(import.meta.dir, "../shell/cl.fish");

function cl(paths: ReturnType<typeof fakeHome>, ...args: string[]) {
  const bin = join(paths.home, "bin");
  write(join(bin, "claude"), '#!/bin/sh\necho "$CLAUDE_CONFIG_DIR"\necho "$ENABLE_CLAUDEAI_MCP_SERVERS"\nprintf "%s\\n" "$@"\n');
  chmodSync(join(bin, "claude"), 0o755);
  const result = Bun.spawnSync(["fish", "--no-config", "-c", `set -p PATH ${bin}; source ${script}; cl $argv`, "--", ...args], {
    env: { ...process.env, HOME: paths.home },
  });
  const [config, connectors, ...argv] = result.stdout.toString().trimEnd().split("\n");
  return { code: result.exitCode, errors: result.stderr.toString(), config, connectors, argv };
}

/** The arguments the tool expects cl to pass. */
function expected(paths: ReturnType<typeof fakeHome>, extras: string[]) {
  const { mcp, dirs } = launchPlan(paths, extras);
  return [
    ...(mcp.length ? ["--mcp-config", ...mcp] : []),
    "--strict-mcp-config",
    ...dirs.flatMap((dir) => ["--plugin-dir", dir]),
  ];
}

test("without profile.json cl behaves as before", () => {
  const paths = fakeHome();
  const result = cl(paths, "--resume");
  expect(result.config).toBe(paths.clDir);
  expect(result.connectors).toBe("false");
  expect(result.argv).toEqual(["--mcp-config", `${paths.clDir}/mcp/engram.json`, "--strict-mcp-config", "--resume"]);
});

test("fish and the tool agree for every combination of extras", () => {
  const paths = fakeHome();
  write(join(paths.clDir, "profile.json"), {
    always: ["mcp:engram", "plugin:solo@other"],
    extras: {
      acme: ["plugin:*@acme", "!plugin:beta@acme"],
      docs: ["mcp:docs", "skill:review"],
      both: ["plugin:*@acme", "mcp:engram"],
    },
  });
  for (const extras of [[], ["acme"], ["docs"], ["both", "acme", "docs"]]) {
    expect(cl(paths, ...extras.map((name) => "+" + name)).argv).toEqual(expected(paths, extras));
  }
});

test("an unknown extra or a broken profile is an error", () => {
  const paths = fakeHome();
  expect(cl(paths, "+nope")).toMatchObject({ code: 1 });
  expect(cl(paths, "+nope").errors).toContain("unknown extra '+nope'");
  write(join(paths.clDir, "profile.json"), "{ broken");
  expect(cl(paths).errors).toContain("invalid");
});

test("cl help lists the extras and what they load without starting claude", () => {
  const paths = fakeHome();
  write(join(paths.clDir, "profile.json"), {
    always: ["mcp:engram"],
    extras: { acme: ["plugin:*@acme", "!plugin:beta@acme", "skill:review"], docs: ["mcp:docs"], empty: [] },
  });
  const result = cl(paths, "help");
  const text = [result.config, result.connectors, ...result.argv].join("\n");
  expect(result.code).toBe(0);
  expect(result.errors).toBe("");
  expect(text).toContain("Usage: cl [+extra ...] [claude options]");
  expect(text).toMatch(/always\n\s+mcp\s+engram/);
  expect(text).toMatch(/\+acme\n\s+plugin\s+alpha\n\s+skill\s+review/);
  expect(text).toMatch(/\+docs\n\s+mcp\s+context7/);
  expect(text).toMatch(/\+empty\n\s+\(empty\)/);
  expect(text).not.toContain("beta");
  expect(text).not.toContain("--strict-mcp-config");
});

test("cl help works without profile.json, and other help spellings reach claude", () => {
  const paths = fakeHome();
  expect(cl(paths, "help").argv.join("\n")).toContain("+renab");
  expect(cl(paths, "--help").argv).toContain("--help");
  expect(cl(paths, "help me fix this").argv).toContain("help me fix this");
  expect(cl(paths, "help", "me").argv.slice(-2)).toEqual(["help", "me"]);
});
