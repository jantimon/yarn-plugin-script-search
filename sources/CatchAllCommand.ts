import type { RunCommand } from "@yarnpkg/plugin-essentials";
import { BaseCommand, getPluginConfiguration } from "@yarnpkg/cli";
// Hack around crazy compiler optimizations which break the import 🤷‍♂️
import * as essentialsPlugin from "@yarnpkg/plugin-essentials";

// Commands the catch-all must not shadow: third-party plugins, plus core
// commands that live outside plugin-essentials.
const ignoreList = [
  "leaf",
  "upgrade-interactive",
  "constraints",
  "version",
  "npm",
  "pack",
  "stage",
  "exec",
  "patch",
  "patch-commit",
  "workspace",
  "workspaces",
];

/**
 * The Fallback Command is `yarn run`.
 * It is part of the `@yarnpkg/plugin-essentials` module.
 *
 * Unfortunately, the `@yarnpkg/plugin-essentials` module does not export the `RunCommand` class.
 *
 * Therefore we extract it from the plugin object.
 * This quite fragile as it depends on implementation details of the RunCommand class.
 *
 * If anything fails this function will NOT break yarn but return undefined.
 */
const getRunCommandClass = (): (new () => RunCommand) | undefined => {
  try {
    // Yarns build process tries to resolve ESM default exports which breaks the import.
    // We work around this with a string literal:
    const essentialPluginCommands = essentialsPlugin["def" + "ault"].commands;
    const RunCommandClass = essentialPluginCommands.find(
      (e) =>
        e.paths &&
        e.usage &&
        e.paths[0][0] === "run" &&
        e.usage.description === "run a script defined in the package.json"
    );
    return RunCommandClass as new () => RunCommand;
  } catch (e) {}
  return class extends BaseCommand {
    constructor() {
      super();
      throw new Error("heuristic module detection failed");
    }
    async execute(): Promise<number | void> {}
  } as unknown as new () => RunCommand;
};

const collectCommandNames = (commands: any): string[] =>
  (Array.isArray(commands) ? commands : [])
    .map((cmd) => (cmd?.paths || []).map((l: any) => l && l[0]))
    .flat()
    .filter(Boolean);

const getCommonCommands = () => {
  const names = new Set<string>(ignoreList);

  // Yarns build process tries to resolve ESM default exports which breaks the import.
  // We work around this with a string literal:
  try {
    for (const name of collectCommandNames(
      essentialsPlugin["def" + "ault"].commands
    )) {
      names.add(name);
    }
  } catch {}

  // Plus the commands of every other default plugin.
  try {
    for (const mod of getPluginConfiguration().modules.values()) {
      const commands =
        (mod as any)?.["def" + "ault"]?.commands ?? (mod as any)?.commands;
      for (const name of collectCommandNames(commands)) {
        names.add(name);
      }
    }
  } catch {}

  return [...names];
};

const getCurrentPath = () => {
  const scriptName = process.argv[2];
  if (
    !scriptName ||
    scriptName.startsWith("-") ||
    getCommonCommands().includes(scriptName)
  ) {
    return "__";
  }
  return scriptName;
};

/**
 * This command will execute if no other script or essential plugin was called.
 *
 * Unfortunately it might conflict with other custom plugins.
 */
export abstract class CatchAllCommand extends getRunCommandClass() {
  static paths = [[getCurrentPath()]];

  constructor() {
    super();
  }

  // Overwrite RunCommand scriptName
  scriptName = getCurrentPath();
}
