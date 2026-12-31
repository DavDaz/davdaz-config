import { expect, test } from "bun:test";
import { measure, measureCommand, readMeasurement } from "../src/adapters/measure.ts";
import { fakeHome } from "./fixture.ts";

const REPORT = `## Context Usage

**Model:** claude-x  
**Tokens:** 58.2k / 400k (15%)

### Estimated usage by category

| Category | Tokens | Percentage |
|----------|--------|------------|
| System prompt | 3.4k | 0.9% |

### MCP Tools

| Tool | Server | Tokens |
|------|--------|--------|
| mcp__context7__a | context7 | 1.5k |
| mcp__context7__b | context7 | 500 |
| mcp__claude_ai_Docs__x | claude_ai_Docs | 100 |

### Memory Files

| Type | Path | Tokens |
|------|------|--------|
| User | /h/.claude/CLAUDE.md | 28.7k |

### Skills

| Skill | Source | Tokens |
|-------|--------|--------|
| review | User | ~60 |
| muted | User | < 20 |
| alpha:alpha-skill | Plugin (alpha) | ~30 |
| dataviz | Built-in | ~480 |
`;

test("measured tokens land on the matching items", async () => {
  const paths = fakeHome();
  const result = await measure("claude", paths, [], async () => REPORT);
  expect(result).toMatchObject({ tokens: 58200, window: 400000 });
  expect(result.items).toMatchObject({
    "mcp:context7": 2000,
    "memory:CLAUDE.md": 28700,
    "skill:review": 60,
    "plugin:alpha@acme": 30,
  });
  expect(result.unlisted.map((row) => row.name)).toEqual(["claude_ai_Docs", "dataviz"]);
  expect(readMeasurement("claude", paths)?.tokens).toBe(58200);
});

test("output that is not a context report is an error", async () => {
  expect(measure("claude", fakeHome(), [], async () => "Not logged in")).rejects.toThrow("Not logged in");
});

test("each environment is measured with its own launch options", () => {
  const paths = fakeHome();
  const main = measureCommand("claude", paths);
  expect(main.env.CLAUDE_CONFIG_DIR).toBeUndefined();
  expect(main.cmd).not.toContain("--strict-mcp-config");

  const clean = measureCommand("cl", paths, ["docs"]);
  expect(clean.env.CLAUDE_CONFIG_DIR).toBe(paths.clDir);
  expect(clean.env.ENABLE_CLAUDEAI_MCP_SERVERS).toBe("false");
  expect(clean.cmd.join(" ")).toContain(`--mcp-config ${paths.clDir}/mcp/engram.json ${paths.clDir}/mcp/docs.json --strict-mcp-config`);
  expect(clean.cmd).toContain('{"disableAllHooks":true}');
});
