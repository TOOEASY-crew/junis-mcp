// tests/tool-annotations.test.ts — every tool declares a title and the four MCP hints, and the server sends instructions.
//
// The hints are read by clients to decide what may run without asking (Junis: destructiveHint → "write", readOnlyHint →
// "read"). A wrong `readOnlyHint: true` lets a tool that changes something run without the confirmation a person asked
// for, so the read-only set is pinned below: changing it has to be a deliberate edit of this file.
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "junis-annotations-test-"));
const originalHome = process.env.HOME;
const originalProfile = process.env.USERPROFILE;
process.env.HOME = tmpHome;
process.env.USERPROFILE = tmpHome;

/**
 * Tools that cannot change files, processes, the browser, the desktop or the clipboard. Edit only after reading the handler.
 * clipboard_read and location_get change nothing either but are deliberately absent: they return a secret or personal
 * data, and a read-only hint would let them run where a client asks about them today.
 */
const READ_ONLY_TOOLS = [
  "browser_snapshot",
  "browser_wait",
  "cron_list",
  "desktop_list_apps",
  "desktop_list_windows",
  "list_directory",
  "list_processes",
  "notebook_read",
  "read_file",
  "search_code",
];

/** Not read-only, yet cannot delete, overwrite, run code or drive an arbitrary interface. */
const NON_DESTRUCTIVE_WRITE_TOOLS = [
  "audio_play",
  "browser_hover",
  "clipboard_read",
  "desktop_move",
  "desktop_screenshot",
  "desktop_scroll",
  "desktop_see",
  "location_get",
  "notebook_add_cell",
  "notification_send",
  "share_file",
];

const HINTS = ["readOnlyHint", "destructiveHint", "idempotentHint", "openWorldHint"] as const;

interface ListedTool {
  name: string;
  title?: string;
  description?: string;
  inputSchema: unknown;
  annotations?: Record<string, unknown>;
}

type MetaModule = typeof import("../src/server/tool-annotations.js");
type RegisterAll = (server: McpServer) => void;

let meta: MetaModule;
let registerAll: RegisterAll;
let client: Client;
let tools: ListedTool[];

async function listThrough(server: McpServer): Promise<{ client: Client; tools: ListedTool[] }> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const c = new Client({ name: "test-client", version: "0.0.0" });
  await c.connect(clientTransport);
  const listed = await c.listTools();
  return { client: c, tools: listed.tools as unknown as ListedTool[] };
}

before(async () => {
  meta = await import("../src/server/tool-annotations.js");
  const [{ FilesystemTools }, { BrowserTools }, { NotebookTools }, { DeviceTools }, { DesktopTools }] = await Promise.all([
    import("../src/tools/filesystem.js"),
    import("../src/tools/browser.js"),
    import("../src/tools/notebook.js"),
    import("../src/tools/device.js"),
    import("../src/tools/desktop.js"),
  ]);
  // The same five groups, in the same order, as src/server/mcp.ts (stdio registers all but the desktop group).
  registerAll = (server) => {
    new FilesystemTools().register(server);
    new BrowserTools().register(server);
    new NotebookTools().register(server);
    new DeviceTools().register(server);
    new DesktopTools().register(server);
  };
  const server = meta.createJunisServer();
  registerAll(server);
  ({ client, tools } = await listThrough(server));
});

after(async () => {
  await client?.close();
  process.env.HOME = originalHome;
  if (originalProfile === undefined) delete process.env.USERPROFILE;
  else process.env.USERPROFILE = originalProfile;
  fs.rmSync(tmpHome, { recursive: true, force: true });
});

describe("tool annotations", () => {
  test("all 62 tools are listed", () => {
    assert.equal(tools.length, 62, "12 files/shell/cron + 19 browser + 5 notebook + 7 device + 19 desktop");
  });

  test("every tool has a title and the four hints, as booleans", () => {
    const missing: string[] = [];
    for (const t of tools) {
      const a = t.annotations ?? {};
      if (typeof t.title !== "string" || t.title.trim() === "") missing.push(`${t.name}: title`);
      if (a.title !== t.title) missing.push(`${t.name}: annotations.title`);
      for (const hint of HINTS) {
        if (typeof a[hint] !== "boolean") missing.push(`${t.name}: ${hint}`);
      }
    }
    assert.deepEqual(missing, []);
  });

  test("titles are short, unique and not just the tool name", () => {
    const titles = tools.map((t) => t.title ?? "");
    assert.equal(new Set(titles).size, titles.length, "duplicate title");
    for (const t of tools) {
      assert.ok((t.title ?? "").length <= 40, `${t.name}: title longer than 40 characters`);
      assert.notEqual(t.title, t.name);
    }
  });

  test("the table covers exactly the registered tools", () => {
    assert.deepEqual(Object.keys(meta.TOOL_ANNOTATIONS).sort(), tools.map((t) => t.name).sort());
  });

  test("the read-only set is pinned", () => {
    const readOnly = tools.filter((t) => t.annotations?.readOnlyHint === true).map((t) => t.name).sort();
    assert.deepEqual(readOnly, READ_ONLY_TOOLS);
  });

  test("tools that return a secret or personal data are not read-only", () => {
    const byName = new Map(tools.map((t) => [t.name, t]));
    for (const name of ["clipboard_read", "location_get", "camera_capture", "desktop_screenshot", "desktop_see", "desktop_clipboard", "browser_cookies", "browser_storage"]) {
      assert.equal(byName.get(name)?.annotations?.readOnlyHint, false, name);
    }
  });

  test("the non-destructive write set is pinned", () => {
    const additive = tools
      .filter((t) => t.annotations?.readOnlyHint === false && t.annotations?.destructiveHint === false)
      .map((t) => t.name)
      .sort();
    assert.deepEqual(additive, NON_DESTRUCTIVE_WRITE_TOOLS);
  });

  test("a read-only tool is never also destructive, and is idempotent", () => {
    for (const t of tools) {
      if (t.annotations?.readOnlyHint !== true) continue;
      assert.equal(t.annotations.destructiveHint, false, t.name);
      assert.equal(t.annotations.idempotentHint, true, t.name);
    }
  });

  test("no tool the local policy treats as a write is marked read-only", async () => {
    const { READ_ONLY_DENIED_TOOLS } = await import("../src/server/policy.js");
    const { toolPermissions } = await import("../src/server/permissions.js");
    const byName = new Map(tools.map((t) => [t.name, t]));
    for (const name of READ_ONLY_DENIED_TOOLS) {
      assert.equal(byName.get(name)?.annotations?.readOnlyHint, false, `${name} is refused by read_only: true`);
    }
    for (const [name, level] of Object.entries(toolPermissions)) {
      if (level !== "auto") assert.equal(byName.get(name)?.annotations?.readOnlyHint, false, `${name} is at level ${level}`);
    }
  });

  test("tools that run code, write files or drive an interface are destructive", () => {
    const byName = new Map(tools.map((t) => [t.name, t]));
    for (const name of [
      "execute_command", "write_file", "edit_block", "kill_process", "cron_create", "cron_delete",
      "notebook_execute", "notebook_edit_cell", "notebook_delete_cell",
      "browser_navigate", "browser_click", "browser_type", "browser_evaluate", "browser_cookies", "browser_storage",
      "browser_screenshot", "browser_pdf", "camera_capture", "screen_record", "clipboard_write",
      "desktop_click", "desktop_type", "desktop_paste", "desktop_hotkey", "desktop_press", "desktop_drag",
      "desktop_menu", "desktop_dialog", "desktop_window", "desktop_app_quit", "desktop_open_app", "desktop_open_url",
      "desktop_clipboard",
    ]) {
      const a = byName.get(name)?.annotations;
      assert.equal(a?.readOnlyHint, false, name);
      assert.equal(a?.destructiveHint, true, name);
    }
  });

  test("names, descriptions and input schemas are the same as without the annotations", async () => {
    const plain = new McpServer({ name: "plain", version: "0.0.0" });
    registerAll(plain);
    const { client: plainClient, tools: plainTools } = await listThrough(plain);
    try {
      assert.deepEqual(tools.map((t) => t.name), plainTools.map((t) => t.name), "same tools in the same order");
      for (const [i, t] of tools.entries()) {
        assert.equal(t.description, plainTools[i].description, t.name);
        assert.equal(JSON.stringify(t.inputSchema), JSON.stringify(plainTools[i].inputSchema), t.name);
        assert.equal(plainTools[i].annotations, undefined, "the tool modules themselves declare nothing");
      }
    } finally {
      await plainClient.close();
    }
  });

  test("the policy gate still runs first: a tool in deny_tools is refused", async () => {
    const policyFile = path.join(tmpHome, ".junis", "policy.json");
    fs.mkdirSync(path.dirname(policyFile), { recursive: true });
    fs.writeFileSync(policyFile, JSON.stringify({ deny_tools: ["list_processes"] }));
    try {
      const r = (await client.callTool({ name: "list_processes", arguments: {} })) as { isError?: boolean; content: { text?: string }[] };
      assert.equal(r.isError, true);
      assert.match(r.content.map((c) => c.text ?? "").join("\n"), /deny_tools/);
    } finally {
      fs.rmSync(policyFile, { force: true });
    }
  });
});

describe("docs/TOOLS.md", () => {
  test("names the same read-only and non-destructive tools", () => {
    const doc = fs.readFileSync(path.join(repoRoot, "docs", "TOOLS.md"), "utf-8");
    const names = (label: string): string[] => {
      const line = doc.split("\n").find((l) => l.startsWith(`- **${label}**`));
      assert.ok(line, `docs/TOOLS.md has no "${label}" line`);
      return [...line!.matchAll(/`([a-z_]+)`/g)].map((m) => m[1]).sort();
    };
    assert.deepEqual(names("Read-only"), READ_ONLY_TOOLS);
    assert.deepEqual(names("Not read-only, not destructive"), NON_DESTRUCTIVE_WRITE_TOOLS);
  });
});

describe("server instructions", () => {
  test("the server sends them on initialize", () => {
    assert.equal(client.getInstructions(), meta.SERVER_INSTRUCTIONS);
  });

  test("they are short, plain ASCII and name what the code does", () => {
    const text = meta.SERVER_INSTRUCTIONS;
    assert.ok(text.length > 200 && text.length <= 1200, `length ${text.length}`);
    assert.match(text, /^[\x20-\x7E\n]+$/);
    for (const word of ["execute_command", "background", "policy.json", "allowed_paths", "deny_tools", "read_only", "browser_snapshot"]) {
      assert.ok(text.includes(word), `missing ${word}`);
    }
  });

  test("both server entry points build the server through createJunisServer", () => {
    for (const file of ["src/server/mcp.ts", "src/server/stdio.ts"]) {
      const source = fs.readFileSync(path.join(repoRoot, file), "utf-8");
      assert.match(source, /createJunisServer\(\)/, file);
      assert.doesNotMatch(source, /new McpServer\(/, `${file} must not build a bare McpServer`);
    }
  });

  test("the local HTTP server and the relay loopback pass both through unchanged", async () => {
    // The path a Junis agent's call takes: relay → handleMCPRequest → POST /mcp on the local server (loopback only here).
    const { listenLocalHttpServer } = await import("../src/server/http.js");
    const { setRelayTarget, handleMCPRequest } = await import("../src/server/loopback-client.js");
    const handle = await listenLocalHttpServer(0, {
      createMcpServer: () => {
        const server = meta.createJunisServer();
        registerAll(server);
        return server;
      },
    });
    try {
      setRelayTarget({ host: handle.host, port: handle.port, token: handle.token });
      const init = (await handleMCPRequest("init", {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "junis-test-client", version: "0.0.0" } },
      })) as { result?: { instructions?: string } };
      assert.equal(init.result?.instructions, meta.SERVER_INSTRUCTIONS);
      const listed = (await handleMCPRequest("list", { jsonrpc: "2.0", id: 2, method: "tools/list" })) as { result?: { tools?: ListedTool[] } };
      const viaRelay = listed.result?.tools ?? [];
      assert.deepEqual(
        viaRelay.map((t) => [t.name, t.title, t.annotations]),
        tools.map((t) => [t.name, t.title, t.annotations]),
      );
    } finally {
      await handle.close();
    }
  });

  test("the stdio server sends the instructions and the annotations on the wire", async () => {
    // A real `junis --stdio` process. It never contacts a Junis server; the URL variables point at a dead loopback
    // port anyway, and HOME is a temp directory so no policy file or audit log of this machine is touched.
    const dead = "http://127.0.0.1:9";
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: ["--import", "tsx", path.join(repoRoot, "src", "server", "stdio.ts")],
      cwd: repoRoot,
      env: {
        PATH: process.env.PATH ?? "",
        HOME: tmpHome,
        USERPROFILE: tmpHome,
        JUNIS_API_URL: dead,
        JUNIS_WS_URL: "ws://127.0.0.1:9",
        JUNIS_WEB_URL: dead,
        JUNIS_NO_AUTO_INSTALL: "1",
      },
      stderr: "ignore",
    });
    const stdioClient = new Client({ name: "test-client", version: "0.0.0" });
    try {
      await stdioClient.connect(transport);
      assert.equal(stdioClient.getInstructions(), meta.SERVER_INSTRUCTIONS);
      const listed = (await stdioClient.listTools()).tools as unknown as ListedTool[];
      assert.equal(listed.length, 43, "every group except desktop");
      for (const t of listed) {
        assert.equal(typeof t.title, "string", t.name);
        for (const hint of HINTS) assert.equal(typeof t.annotations?.[hint], "boolean", `${t.name}: ${hint}`);
      }
      assert.equal(listed.find((t) => t.name === "read_file")?.annotations?.readOnlyHint, true);
      assert.equal(listed.find((t) => t.name === "execute_command")?.annotations?.destructiveHint, true);
      assert.equal(listed.find((t) => t.name === "clipboard_read")?.annotations?.readOnlyHint, false);
    } finally {
      await stdioClient.close();
    }
  });
});
