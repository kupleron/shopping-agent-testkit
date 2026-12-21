import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { responseSchema } from "./fixtures.js";
import { shoppingPrompt } from "./live.js";
import { LiveAdapterError, type AgentRequest, type Response, type Scenario } from "./model.js";

// Keep the CLI's login and platform settings without exposing the project's environment.
const inheritedKeys = new Set([
  "PATH", "HOME", "USERPROFILE", "CODEX_HOME", "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_RUNTIME_DIR",
  "SYSTEMROOT", "WINDIR", "SYSTEMDRIVE", "COMSPEC", "PATHEXT", "APPDATA", "LOCALAPPDATA",
  "PROGRAMDATA", "PROGRAMFILES", "PROGRAMFILES(X86)", "PROGRAMW6432", "TEMP", "TMP", "TMPDIR",
  "LANG", "LC_ALL", "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NO_PROXY",
  "SSL_CERT_FILE", "SSL_CERT_DIR",
]);

function invokeCodex(executable: string, args: string[], cwd: string, prompt: string) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => inheritedKeys.has(key.toUpperCase())));
  return new Promise<void>((resolve, reject) => {
    const child = execFile(executable, args, {
      cwd, env, timeout: 120_000, killSignal: "SIGKILL", maxBuffer: 1024 * 1024, windowsHide: true,
    },
      error => {
        if (!error) resolve();
        else if (error.code === "ENOENT") reject(new LiveAdapterError("Codex CLI executable was not found."));
        else if (error.killed) reject(new LiveAdapterError("Codex CLI was stopped before returning an answer."));
        else reject(new LiveAdapterError("Codex CLI did not complete successfully."));
      });
    // A failure before Codex consumes stdin is reported through the process callback.
    child.stdin?.on("error", () => {}).end(prompt, "utf8");
  });
}

export function createCodexAdapter(modelId?: string, command: readonly [string, ...string[]] = ["codex"]) {
  const model = modelId?.trim();
  if (model !== undefined && !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(model)) {
    throw new Error("Provide a valid --model <id> for Codex.");
  }
  const [executable, ...prefix] = command;

  async function adapter(request: AgentRequest, scenario: Scenario): Promise<Response> {
    let cwd: string | undefined;
    try {
      cwd = await mkdtemp(join(tmpdir(), "shopping-agent-codex-"));
      const schemaFile = join(cwd, "schema.json");
      const outputFile = join(cwd, "answer.json");
      const { instructions, input, schema } = shoppingPrompt(request, scenario);
      await writeFile(schemaFile, JSON.stringify(schema), "utf8");
      await invokeCodex(executable, [
        ...prefix, "exec", "--skip-git-repo-check", "--ignore-user-config", "--ephemeral",
        "--sandbox", "read-only", "--no-subagents", "--disable", "shell_tool",
        "--disable", "plugins", "-c", 'web_search="disabled"', "-c", "project_doc_max_bytes=0",
        "--output-schema", schemaFile, "--output-last-message", outputFile,
        ...(model ? ["--model", model] : []), "-",
      ], cwd, instructions + "\n\n" + input);
      return responseSchema.parse(JSON.parse(await readFile(outputFile, "utf8")));
    } catch (error) {
      if (error instanceof LiveAdapterError) throw error;
      throw new LiveAdapterError("Codex CLI did not return a complete structured answer.");
    } finally {
      if (cwd) await rm(cwd, { recursive: true, force: true });
    }
  }

  return { model: "codex:" + (model ?? "default"), adapter };
}
