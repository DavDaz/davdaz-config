import { Box, Text, useApp, useInput, useStdout } from "ink";
import { useState } from "react";
import { readInventory } from "../adapters/inventory.ts";
import { copyToCl, nextState, setState } from "../adapters/manage.ts";
import { measure, readMeasurement, spawnRunner, type Runner } from "../adapters/measure.ts";
import type { Paths } from "../adapters/paths.ts";
import { changesFor, markReviewed } from "../adapters/snapshots.ts";
import type { Measurement } from "../domain/context.ts";
import type { Change } from "../domain/diff.ts";
import { formatTokens, LABELS, summarize, totalTokens } from "../domain/summary.ts";
import { CATEGORIES, type EnvId, type Item, type State } from "../domain/types.ts";

const ENVS: EnvId[] = ["claude", "cl"];
const MARKS: Record<State, [string, string]> = {
  on: ["●", "green"],
  always: ["●", "green"],
  extra: ["◐", "yellow"],
  off: ["○", "gray"],
};
const BADGES: Record<Change, string> = { new: "cyan", updated: "yellow", removed: "red" };

function load(env: EnvId, paths: Paths) {
  const inventory = readInventory(env, paths);
  return { inventory, changes: changesFor(inventory, paths), measured: readMeasurement(env, paths) };
}

const loadAll = (paths: Paths) => ({ claude: load("claude", paths), cl: load("cl", paths) });

interface Row extends Partial<Item> {
  id: string;
  name: string;
  change?: Change;
}

export function App({ paths, runner = spawnRunner }: { paths: Paths; runner?: Runner }) {
  const { exit } = useApp();
  const { stdout } = useStdout();
  const [data, setData] = useState(() => loadAll(paths));
  const [env, setEnv] = useState<EnvId>("claude");
  const [tab, setTab] = useState(0);
  const [cursor, setCursor] = useState(0);
  const [filter, setFilter] = useState("");
  const [typing, setTyping] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const { inventory, changes, measured } = data[env];
  const category = CATEGORIES[tab]!;

  const removed: Row[] = [...changes]
    .filter(([id, change]) => change === "removed" && id.startsWith(`${category}:`))
    .map(([id, change]) => ({ id, name: id.slice(category.length + 1), change }));
  const rows: Row[] = [
    ...inventory.items
      .filter((item) => item.category === category)
      .map((item) => ({ ...item, change: changes.get(item.id) })),
    ...removed,
  ]
    .filter((row) => row.name.toLowerCase().includes(filter.toLowerCase()))
    // Changes first: they are what you came to see.
    .sort((a, b) => Number(Boolean(b.change)) - Number(Boolean(a.change)));

  const selected = Math.min(cursor, Math.max(rows.length - 1, 0));
  const current = rows[selected];
  const height = Math.max(((stdout as NodeJS.WriteStream).rows || 30) - 12, 6);
  const first = Math.max(0, Math.min(selected - Math.floor(height / 2), rows.length - height));

  const reset = () => {
    setCursor(0);
    setFilter("");
  };

  async function runMeasure() {
    setBusy(true);
    setMessage(`Measuring ${env}…`);
    try {
      const result = await measure(env, paths, [], runner);
      setData((previous) => ({ ...previous, [env]: { ...previous[env], measured: result } }));
      setMessage(`Measured ${env}: ${formatTokens(result.tokens, false)} tokens`);
    } catch (error) {
      setMessage((error as Error).message);
    }
    setBusy(false);
  }

  /** Runs a change, then rereads disk: changes made here stay marked until reviewed. */
  async function change(action: () => Promise<string>) {
    setBusy(true);
    try {
      const done = await action();
      setData(loadAll(paths));
      setMessage(`${done}. Applies to the next session.`);
    } catch (error) {
      setMessage((error as Error).message);
    }
    setBusy(false);
  }

  useInput((input, key) => {
    if (typing) {
      if (key.return) setTyping(false);
      else if (key.escape) {
        setTyping(false);
        setFilter("");
      } else if (key.backspace || key.delete) setFilter((value) => value.slice(0, -1));
      else if (input && !key.ctrl && !key.tab) setFilter((value) => value + input);
      return;
    }
    if (input === "q") return exit();
    if (input === "/") return setTyping(true);
    if (key.escape) return setFilter("");
    if (key.tab) {
      setEnv((value) => ENVS[(ENVS.indexOf(value) + 1) % ENVS.length]!);
      return reset();
    }
    if (key.leftArrow || input === "h" || key.rightArrow || input === "l") {
      const step = key.rightArrow || input === "l" ? 1 : CATEGORIES.length - 1;
      setTab((value) => (value + step) % CATEGORIES.length);
      return reset();
    }
    if (key.upArrow || input === "k") return setCursor(Math.max(selected - 1, 0));
    if (key.downArrow || input === "j") return setCursor(Math.min(selected + 1, rows.length - 1));
    if (input === "r") {
      markReviewed(inventory, paths);
      setData((previous) => ({ ...previous, [env]: { ...previous[env], changes: new Map() } }));
      return setMessage("Marked as reviewed");
    }
    if (busy) return;
    if (input === "m") return void runMeasure();
    if (!current?.state) return;
    if (input === " ") {
      const next = nextState(env, current.state);
      void change(async () => {
        await setState(env, current.id, next, paths, { runner });
        return `${current.name}: ${next}`;
      });
    }
    if (input === "c" && env === "claude") void change(() => copyToCl(current.id, paths));
  });

  return (
    <Box flexDirection="column" paddingX={1}>
      <Header env={env} changes={changes.size} tokens={totalTokens(inventory)} measured={measured} />
      <Box borderStyle="single" borderLeft={false} borderRight={false} borderColor="gray">
        <Box flexDirection="column" width={24} flexShrink={0}>
          {CATEGORIES.map((id, index) => {
            const summary = summarize(inventory, id);
            const real = inventory.items.filter((item) => item.category === id && measured?.items[item.id] !== undefined);
            const tokens = real.length
              ? formatTokens(real.reduce((sum, item) => sum + measured!.items[item.id]!, 0), false)
              : formatTokens(summary.tokens);
            const changed = [...changes.keys()].some((entry) => entry.startsWith(`${id}:`));
            return (
              <Text key={id} inverse={index === tab} wrap="truncate">
                {changed ? "*" : " "}
                {LABELS[id].padEnd(8)}
                {String(summary.loaded).padStart(3)} {tokens.padStart(7)}{" "}
              </Text>
            );
          })}
        </Box>
        <Box flexDirection="column" flexGrow={1} marginLeft={2}>
          {rows.length === 0 && <Text dimColor>Nothing here</Text>}
          {rows.slice(first, first + height).map((row, index) => (
            <ItemRow key={row.id} row={row} selected={first + index === selected} measured={measured?.items[row.id]} />
          ))}
          {rows.length > height && (
            <Text dimColor>
              {selected + 1}/{rows.length}
            </Text>
          )}
        </Box>
      </Box>
      <Text dimColor wrap="truncate">
        {current
          ? [current.detail, current.source, current.onUse && `${formatTokens(current.onUse)} on use`]
              .filter(Boolean)
              .join(" · ")
          : " "}
      </Text>
      {(typing || filter) && <Text>/{filter}{typing ? "▏" : ""}</Text>}
      {message && <Text color="cyan" wrap="truncate">{message}</Text>}
      <Text dimColor>tab env  ←→ category  ↑↓ move  space state  c copy to cl  m measure  r reviewed  / find  q quit</Text>
    </Box>
  );
}

function Header(props: { env: EnvId; changes: number; tokens: number; measured: Measurement | null }) {
  const { env, changes, tokens, measured } = props;
  return (
    <Box justifyContent="space-between">
      <Box gap={2}>
        <Text bold>ccenv</Text>
        {ENVS.map((id) => (
          <Text key={id} inverse={id === env} color={id === env ? "cyan" : undefined}>
            {` ${id} `}
          </Text>
        ))}
        <Text dimColor>
          {measured
            ? `${formatTokens(measured.tokens, false)} / ${formatTokens(measured.window, false)} measured ${measured.at.slice(0, 10)}`
            : `${formatTokens(tokens)} on disk`}
        </Text>
      </Box>
      {changes > 0 && (
        <Text color="yellow">
          {changes} change{changes === 1 ? "" : "s"} since last review
        </Text>
      )}
    </Box>
  );
}

function ItemRow({ row, selected, measured }: { row: Row; selected: boolean; measured?: number }) {
  const [mark, color] = row.state ? MARKS[row.state] : ["×", "red"];
  const extras = row.extras?.map((name) => `+${name}`).join(" ");
  return (
    <Box gap={1}>
      <Text color={color}>{mark}</Text>
      <Box flexGrow={1} flexShrink={1}>
        <Text bold={selected} inverse={selected} wrap="truncate">
          {row.name}
        </Text>
        {row.change && <Text color={BADGES[row.change]}> {row.change.toUpperCase()}</Text>}
      </Box>
      <Text dimColor>{row.version?.slice(0, 8) ?? ""}</Text>
      <Box width={7} justifyContent="flex-end" flexShrink={0}>
        <Text>{measured === undefined ? formatTokens(row.tokens) : formatTokens(measured, false)}</Text>
      </Box>
      <Box width={8} flexShrink={0}>
        <Text color={color} wrap="truncate">
          {row.state === "extra" ? extras : (row.state ?? "")}
        </Text>
      </Box>
    </Box>
  );
}
