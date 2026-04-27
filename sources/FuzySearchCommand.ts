import { spawn } from "child_process";
import { CatchAllCommand } from "./CatchAllCommand";
import { FuseAutoComplete } from "./fuseAutoComplete";
import { readCurrentPackage } from "./readCurrentPackage";

const pluginCommandName = "x";

const fetchDocs = (
  documentationScript: string,
  scriptName: string,
  cwd: string
): Promise<string> =>
  new Promise((resolve) => {
    // `yarn run …` so the user's script wins over any built-in command of the same name.
    const proc = spawn("yarn", ["run", documentationScript, scriptName], {
      cwd,
      stdio: ["ignore", "pipe", "ignore"],
      env: { ...process.env, FORCE_COLOR: "1" },
    });
    let out = "";
    proc.stdout.on("data", (chunk) => {
      out += chunk.toString();
    });
    proc.on("close", () => resolve(out.trimEnd()));
    proc.on("error", () => resolve(""));
  });

export class FuzySearchCommand extends CatchAllCommand {
  async execute() {
    try {
      // Run the current script name
      // e.g. yarn dev
      return await super.execute();
    } catch (e) {
      // Ignore unknown errors
      if (
        !(
          e instanceof Error &&
          e.message.startsWith("Couldn't find a script name")
        )
      ) {
        throw e;
      }
      // Prompt the user for a new script
      const { cmd, args } = await this.askForScriptName();
      this.scriptName = cmd;
      this.args = args;
      if (cmd) {
        // Execute the script
        this.execute();
      }
    }
  }

  private async askForScriptName(): Promise<{ cmd: string; args: string[] }> {
    const packageContext = await readCurrentPackage(this);

    // Ignore x as scriptName to allow `yarn x` or `yarn x baz`
    const cliArgs = process.argv.slice(
      this.scriptName !== pluginCommandName ? 2 : 3
    );
    const input = cliArgs.shift() || "";

    if (input) {
      console.log(`"yarn ${input}" not found in ${packageContext.name}\n\n`);
    }

    const { documentation } = packageContext.pluginConfig;
    const cwd = this.context.cwd as unknown as string;
    const getDocs = documentation
      ? (scriptName: string) => fetchDocs(documentation, scriptName, cwd)
      : undefined;

    const prompt = new FuseAutoComplete({
      name: "scriptToRun",
      message: "🔍 search for a command (Enter to run)",
      limit: 10,
      choices: packageContext.scriptNames,
      input,
      getDocs,
    });

    const cmd = await prompt.run().catch(() => null);
    if (cmd === null) {
      return { cmd: "", args: [] };
    }

    // Pass through the remaining CLI args directly — no second confirmation prompt.
    return { cmd, args: cliArgs };
  }
}
