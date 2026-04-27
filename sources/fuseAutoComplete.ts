import AutoComplete from "enquirer/lib/prompts/AutoComplete";
import Fuse from "fuse.js";

interface FuseAutoCompleteOptions {
  name: string;
  message: string;
  limit: number;
  choices: string[];
  input: string;
  getDocs?: (scriptName: string) => Promise<string>;
}

const FOCUS_DEBOUNCE_MS = 150;

export class FuseAutoComplete extends AutoComplete {
  private docsCache: Map<string, string>;
  private docsPending: Set<string>;
  private getDocs?: (scriptName: string) => Promise<string>;

  constructor(options: FuseAutoCompleteOptions) {
    super({
      suggest: (input: string, choices: { message: string }[]) => {
        const fuse = new Fuse(choices, { keys: ["message"] });
        const result = input.length
          ? fuse.search(input).map((item) => item)
          : choices;
        return result;
      },
      ...options,
    });

    this.docsCache = new Map<string, string>();
    this.docsPending = new Set<string>();
    this.getDocs = options.getDocs;

    // Patch the initial state to allow setting an initial value
    (this as any).state.cursor = (options.input || "").length;
  }

  async run() {
    const result = super.run();
    setTimeout(() => {
      (this as any).complete().catch(() => {
        setTimeout(() => {
          (this as any).complete();
        }, 20);
      });
    }, 20);
    return result;
  }

  private focusedName(): string | undefined {
    const focused = (this as any).focused;
    if (!focused) return undefined;
    const name: unknown = focused.message ?? focused.name ?? focused.value;
    return typeof name === "string" ? name : undefined;
  }

  private scheduleDocsFetch(name: string) {
    if (!this.getDocs) return;
    if (this.docsCache.has(name) || this.docsPending.has(name)) return;
    this.docsPending.add(name);

    // Debounce so rapid up/down navigation doesn't spawn N subprocesses.
    setTimeout(() => {
      if (this.focusedName() !== name) {
        this.docsPending.delete(name);
        return;
      }
      this.getDocs!(name)
        .then((docs) => this.docsCache.set(name, docs))
        .catch(() => this.docsCache.set(name, ""))
        .finally(() => {
          this.docsPending.delete(name);
          if (this.focusedName() === name) {
            (this as any).render();
          }
        });
    }, FOCUS_DEBOUNCE_MS);
  }

  async footer() {
    if (!this.getDocs) return "";
    const name = this.focusedName();
    if (!name) return "";

    this.scheduleDocsFetch(name);

    const cached = this.docsCache.get(name);
    const body = cached !== undefined ? cached : "  Loading docs…";
    return "\n" + body;
  }
}
