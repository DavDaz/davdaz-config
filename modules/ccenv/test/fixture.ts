import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathsFor, type Paths } from "../src/adapters/paths.ts";

export function write(path: string, content: string | object) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof content === "string" ? content : JSON.stringify(content, null, 2));
}

export const skillFile = (name: string, description: string, body = "Body.") =>
  `---\nname: ${name}\ndescription: ${description}\n---\n${body}\n`;

export function fakeHome(): Paths {
  const paths = pathsFor(mkdtempSync(join(tmpdir(), "ccenv-test-")));
  const { claudeDir, claudeJson, clDir } = paths;

  const plugin = (id: string, skill: string) => {
    const root = join(claudeDir, "plugins/cache", id);
    write(join(root, ".claude-plugin/plugin.json"), { name: id.split("@")[0], version: "1.0.0" });
    write(join(root, "skills", skill, "SKILL.md"), skillFile(skill, "Plugin skill."));
    return root;
  };
  const installed = Object.fromEntries(
    ["alpha@acme", "beta@acme", "solo@other"].map((id) => [
      id,
      [{ scope: "user", version: "1.0.0", installPath: plugin(id, `${id.split("@")[0]}-skill`) }],
    ]),
  );
  write(join(claudeDir, "plugins/installed_plugins.json"), { version: 2, plugins: installed });
  write(join(claudeDir, "settings.json"), {
    theme: "dark",
    enabledPlugins: { "alpha@acme": true, "beta@acme": true },
    skillOverrides: { muted: "off" },
    hooks: { SessionStart: [{ hooks: [{ type: "command", command: "/opt/bin/greet.sh --token s3cret-hook" }] }] },
  });
  write(join(claudeDir, "CLAUDE.md"), "x".repeat(400));
  write(join(claudeDir, "skills/review/SKILL.md"), skillFile("review", "Review code.", "y".repeat(4000)));
  write(join(claudeDir, "skills/muted/SKILL.md"), skillFile("muted", "Muted skill."));
  write(join(paths.home, "external/linked/SKILL.md"), skillFile("linked", "Linked: with a colon."));
  symlinkSync(join(paths.home, "external/linked"), join(claudeDir, "skills/linked"));
  write(join(claudeDir, "skills/synced/bucket/pdf/SKILL.md"), skillFile("pdf", "Read PDFs."));
  write(join(claudeDir, "agents/judge.md"), skillFile("judge", "Judges code."));
  write(claudeJson, {
    mcpServers: {
      context7: { command: "npx", args: ["--api-key", "s3cret-arg"], env: { KEY: "s3cret-env" } },
      remote: { type: "http", url: "https://mcp.example.com/x?key=s3cret-url", headers: { Authorization: "s3cret-header" } },
      engram: { command: "/opt/bin/engram" },
    },
  });

  write(join(clDir, "CLAUDE.md"), "z".repeat(40));
  write(join(clDir, "settings.json"), { model: "opusplan" });
  write(join(clDir, "mcp/engram.json"), { mcpServers: { engram: { command: "/opt/bin/engram" } } });
  write(join(clDir, "mcp/docs.json"), { mcpServers: { context7: { command: "npx" } } });
  return paths;
}
