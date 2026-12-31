import { expect, test } from "bun:test";
import { render } from "ink-testing-library";
import { join } from "node:path";
import { App } from "../src/ui/app.tsx";
import { fakeHome, skillFile, write } from "./fixture.ts";

const tick = () => Bun.sleep(30);

async function open(paths = fakeHome()) {
  const ui = render(<App paths={paths} />);
  await tick();
  const press = async (...keys: string[]) => {
    for (const key of keys) {
      ui.stdin.write(key);
      await tick();
    }
  };
  return { ...ui, press, screen: () => ui.lastFrame() ?? "" };
}

const TAB = "\t";
const RIGHT = "\u001B[C";

test("shows categories and items, and switches environment with tab", async () => {
  const ui = await open();
  await ui.press(RIGHT);
  expect(ui.screen()).toContain("Plugins");
  expect(ui.screen()).toContain("alpha@acme");
  await ui.press(TAB, RIGHT, RIGHT);
  expect(ui.screen()).toContain("engram");
  expect(ui.screen()).toContain("+docs");
});

test("filters items by name", async () => {
  const ui = await open();
  await ui.press(RIGHT, "/", "s", "o", "l", "o");
  expect(ui.screen()).toContain("solo@other");
  expect(ui.screen()).not.toContain("alpha@acme");
});

test("marks changes and clears them when reviewed", async () => {
  const paths = fakeHome();
  (await open(paths)).unmount();
  write(join(paths.claudeDir, "skills/fresh/SKILL.md"), skillFile("fresh", "New."));

  const ui = await open(paths);
  expect(ui.screen()).toContain("1 change since last review");
  await ui.press(RIGHT, RIGHT);
  expect(ui.screen()).toContain("NEW");
  await ui.press("r");
  expect(ui.screen()).not.toContain("since last review");
});

test("space changes the state and c offers an item to cl", async () => {
  const paths = fakeHome();
  const ui = await open(paths);
  await ui.press(RIGHT, RIGHT, "/", "r", "e", "v", "i", "e", "w", "\r", "c");
  expect(ui.screen()).toContain("skill:review added to cl as an extra");
  await ui.press(" ");
  expect(ui.screen()).toContain("review: off. Applies to the next session.");
  expect(ui.screen()).toContain("UPDATED");
});
