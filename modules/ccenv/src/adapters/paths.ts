import { homedir } from "node:os";
import { join } from "node:path";

export interface Paths {
  home: string;
  claudeDir: string;
  claudeJson: string;
  clDir: string;
  stateDir: string;
}

export const pathsFor = (home: string = homedir()): Paths => ({
  home,
  claudeDir: join(home, ".claude"),
  claudeJson: join(home, ".claude.json"),
  clDir: join(home, ".claude-clean"),
  stateDir: join(home, ".local/state/ccenv"),
});
