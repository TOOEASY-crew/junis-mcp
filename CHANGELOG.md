# Changelog

## Unreleased

### Added
- **Shared-folders mode** (`allowed_paths` in `~/.junis/policy.json`, or `npx junis policy --folders <dir>`).
  File tools work only inside the listed folders — reads and `write_file` alike, symbolic links followed,
  `~/.junis` never — and every tool that could reach other files another way (shell, scheduler, notebook
  execution, browser, desktop control, clipboard, camera, screen, process list) is refused. Meant for a
  personal assistant that may keep files in one folder and do nothing else on the computer. Off by default:
  with no `allowed_paths` nothing changes.
- **`deny_tools`**: tool names (or a prefix such as `desktop_*`) this device never runs. It is checked before
  every tool, including the browser, desktop and device tools that the policy file did not reach before.
- **`npx junis --pair`** connects this computer to an app built on Junis, for people who have an account in
  that app and none at junis.ai. It shows a code to type into the app ("Connect my computer") instead of
  opening the junis.ai sign-in page; the app approves the code for the person's account. The computer is then
  used only in that person's own conversations. When such a connection expires, the background service shows a
  notification and stops instead of opening a sign-in page that person cannot use. Needs a Junis server with
  app-user device pairing (`POST /api/external/me/devices/pair`).
- **`npx junis policy`** shows the policy in effect and sets the two lists (`--folders`, `--all-folders`,
  `--deny-tools`, `--allow-all-tools`), keeping every other key of the file; a file it cannot parse is not
  overwritten. `npx junis status` adds the limits when any is set.

- `browser_wait`: the fixed delay `timeMs` is now limited to 1,800,000 ms (30 minutes). The wait holds the browser
  lock, so a larger value blocked every other browser tool for that long; 30 minutes is also the longest a device
  tool call can take on the Junis platform. Values up to the limit behave as before; a larger one is refused with
  a validation error that names the limit.

- **Tool annotations and server instructions.** Every tool now declares a title and the four MCP hints
  (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`), and the server sends `instructions`
  on connect: it operates this computer, the actions are real, what the policy file can refuse, and how to
  run a long command in the background. Ten tools are read-only (`read_file`, `list_directory`,
  `search_code`, `list_processes`, `cron_list`, `notebook_read`, `browser_snapshot`, `browser_wait`,
  `desktop_list_apps`, `desktop_list_windows`); a tool with a mode argument is classed by its most
  dangerous mode, so `browser_screenshot` (can write to a path) and `browser_cookies` (can clear) are not.
  `clipboard_read` and `location_get` change nothing but are not marked read-only either, because they
  return what may be a password or is personal data. Tool names, descriptions, input schemas and results
  are unchanged.
  A client that asks before destructive tools — on junis.ai, an organization's "ask before write" or
  "read only" tool rule — will now ask for, or block, browser and desktop actions it let through or only
  asked about before, and will let the ten read-only tools run. See `docs/TOOLS.md`, "Annotations".

### Changed
- The "confirm" level in the permission table is documented as what it is: the device runs those tools
  without asking, and approval before a call is done on junis.ai (an agent's device link lists the tools
  that ask first; the person answers in the conversation). The README no longer says a local prompt is planned.

## 0.5.4 — 2026-11-09

Same code as 0.5.3. The 0.5.3 upload was held by the registry for a while and refused again (409), so the release was cut as 0.5.4; 0.5.3 appeared later and is identical.

### Security
- **Relay mode always protects the local HTTP server with a bearer token.** `npx junis` (foreground or
  background) generates a token on the first start without one, prints it and saves it as
  `local_relay_token` in `~/.junis/config.json`; `npx junis token` prints it again, with the
  `claude mcp add` line for a local HTTP client. `--no-token` is refused in relay mode. A background
  service started from an older config without a saved token uses a token that is not written anywhere
  until it is restarted (`npx junis stop`, then `npx junis`). The junis.ai relay itself is unaffected — it
  passes the token in-process. `--local` on loopback is unchanged: the token is optional unless you set one
  with `--token` (the relay token has its own key, so a relay run does not change `--local`). **If you pointed a local HTTP MCP client at a relay-mode
  `http://localhost:3000/mcp` without a token, add the header shown by `npx junis token`.**
- **`--local --foreground` no longer connects to the cloud.** The combination used to take the relay path — it
  logged in and joined the relay while being treated as local-only, so the local server came up without a
  token. `--local` now always wins: local server only, no login.
- **`deny_read_paths` covers more tools and more files.** `list_directory` and `search_code` are refused
  on a denied directory, lines from denied files are dropped from `search_code` results, `notebook_read`,
  `notebook_edit_cell`, `notebook_add_cell`, `notebook_delete_cell` and `notebook_execute` are checked, and `browser_navigate` refuses a `file://` URL
  that points at a denied path. Patterns match without regard to case on macOS and Windows, where the file
  system does the same by default (`~/.SSH/ID_rsa` was readable before). The default list now also includes
  `~/.ssh/*.pem`, `~/.junis-kit/credentials.json`, `~/.kube/config`, `~/.azure/**`, `~/.config/gh/hosts.yml`,
  `~/.npmrc`, `~/.docker/config.json`, `~/.netrc`, `~/.pgpass`, `~/.git-credentials` and Firefox
  `cookies.sqlite` / `logins.json`. A refused call is written to the audit log with the path or URL.

## 0.5.2 — 2026-11-05

### Security
- The audit log now records failed calls too: a block edit or file share that fails, a process kill
  whose `kill` or `taskkill` fails, and a cron create or delete that changed nothing (duplicate command,
  no matching job) are logged with outcome `error`. As before, no file text or command output is written.

### Changed
- The MCP server name in the CLI help and the local endpoint hint is `junis-device`, matching the README
  and `setup-mac.sh`. The npm package is still `junis`.
- CLI notifications and `setup-mac.sh` messages are in English.

### Documentation
- README: what `npx` installs, who can reach the local server without a token, the upload hosts, what the
  policy file does not cover, what `logout` leaves behind, the exact audit log coverage and the Windows
  `sh` requirement. SECURITY.md says which traffic the server check covers.

## 0.5.1 — 2026-11-05

### Documentation
- README rewritten. The per-tool reference moved to `docs/TOOLS.md`. No code changes.

## 0.5.0 — 2026-11-05

### Security
- **Server URL guard.** `JUNIS_API_URL`, `JUNIS_WS_URL` and `JUNIS_WEB_URL` are only accepted for
  `junis.ai` / `*.junis.ai` over `https`/`wss`, or for loopback addresses (`localhost`, `127.0.0.1`, `::1`)
  with any scheme. Any other host is refused at startup with a clear error unless
  `JUNIS_ALLOW_CUSTOM_SERVER=1` is set, in which case a red warning names the host. The daemon service files
  (launchd plist, systemd unit) persist URL variables only when they passed the guard, and every value is
  escaped so a crafted path or variable cannot inject keys or directives.
- **Local policy file** `~/.junis/policy.json` (optional, see README): `deny_read_paths` (default: SSH keys,
  AWS credentials, GnuPG, macOS keychains, browser `Cookies`/`Login Data` databases and `~/.junis/config.json`
  are refused by `read_file`, `edit_block`, `share_file` and `browser_upload`), `deny_command_patterns`
  for `execute_command` and `cron_create` (built-in: only destructive forms such as `rm -rf /`, `mkfs`,
  `dd of=/dev/…`, the fork bomb and redirects to a raw disk), and `read_only: true` (refuses the tools that
  write files, run commands, change cron or processes, upload files or change and run notebooks).
  Users can override every list (`"deny_read_paths": []` turns the read guard off).
- **Audit log** `~/.junis/logs/audit.jsonl` (owner-only, 5 MB rotation, `JUNIS_AUDIT_LOG=0` to disable):
  one line per `execute_command`, `write_file`, `edit_block`, `kill_process`, `cron_create`, `cron_delete`,
  `share_file` and `browser_upload` with the tool, a short argument summary, the time and the outcome.
  File contents and command output are never logged.
- **Uploads** (`share_file`, large screenshots) only PUT over `https` to `junis.ai`, `*.junis.ai`, the
  object storage wildcard listed in `src/relay/upload.ts`, or hosts you add in `JUNIS_UPLOAD_HOSTS`. With
  `JUNIS_ALLOW_CUSTOM_SERVER=1` any https host is accepted. Loopback addresses are always accepted, over http
  too, for local development. `authorization`/`cookie` headers in `required_headers` are dropped.
- The config-save failure message no longer prints the device token; it prints the path and a redacted config.
- `search_code` passes the pattern and directory after `--`, `kill_process` accepts only positive integer
  PIDs, temporary files use private `mkdtemp` directories, and the Windows scheduled task runs with limited
  privileges (`/RL LIMITED`) with quoted paths.
- `location_get` IP fallback uses an `https` source (`ipapi.co`) instead of plain `http`.

### Changed
- Requires Node.js 20.12 or newer. Earlier releases declared Node 18 but their dependencies already needed 20.12.
- `read_file` and `share_file` refuse files larger than 50 MB (`JUNIS_MAX_FILE_MB` to change).
- `execute_command` with `background: true` starts the process detached and returns its PID.
- The `execute_command` tool description no longer tells the model to skip confirmation.
- The peekaboo (desktop tools) Homebrew auto-install prints what it is about to run first;
  `JUNIS_NO_AUTO_INSTALL=1` skips it.
- The MCP server reports the real package version instead of `0.1.0`.
- `playwright-core` dependency pinned to `^1.50.0`.

### Added
- `LICENSE` (MIT), `SECURITY.md`, GitHub Actions CI and tag-based npm publish workflows.
- README in English with the endpoints, the complete tool list and a "Security and privacy" section.

## 0.4.10 — 2026-10-06

### Fixed
- Device uploads (`upload_url_request`) now send exactly the headers the server returns in
  `required_headers` with the presigned PUT. Some object storage backends require extra headers on the
  PUT; the old client hard-coded only `Content-Type`, so uploads to such a backend failed with `400`. Servers that do
  not send `required_headers` get the previous behaviour.

## 0.4.9 — 2026-10-06

### Fixed
- `browser_wait` with a `loadState` no longer fails when the page is already loaded but the load-state
  event never fires again (for example `networkidle` on a page that keeps polling, or a wait issued after
  the page finished loading). On a load-state timeout it checks `document.readyState`: `domcontentloaded`
  counts as met at `interactive` or `complete`, `load` and `networkidle` at `complete`. It then returns
  "Wait condition met (best-effort) … do not repeat" instead of an error. Text/selector waits and
  non-timeout errors are unchanged, and a page that is still loading keeps the original timeout error.

### Added
- `browser_wait` accepts `timeoutMs` (integer, 500–120000) to cap a single wait. Omitting it keeps the
  previous 20-second default, so existing callers are unaffected.

## 0.4.8 — 2026-09-30

### Security
- Device login (`npx junis`) now proves it is the CLI that started the login: it sends
  `poll_challenge` = base64url(SHA-256(verifier)) with `/api/auth/device/start` and the verifier in
  `X-Poll-Verifier` on every poll. Newer servers hand the device token only to that caller,
  once. A leaked approval link (the code in the URL) is no longer enough to take the token. Older
  servers ignore both and keep working.
- A local server started **without** a token refuses browser requests (`POST /mcp` carrying an `Origin`
  header, `403`), including pages served from another localhost port. Previously any local web page
  (for example a dev server with an XSS) could call `execute_command`. Coding agents, the CLI and the
  cloud relay send no `Origin` and are unaffected; to call the server from a browser, start it with
  `--token <value>` and send `Authorization: Bearer <value>`.
- `~/.junis` is owner-only (`0700`) and `config.json` is created `0600` from the start (an existing
  `0644` file is narrowed before the new token is written). Existing installs are tightened on the next
  start.

## 0.4.7 — 2026-09-29

### Security
- Upgrade if you run 0.4.6 or earlier: those versions expose every device tool to the local network.
- The local MCP server (`--local`, and the loopback server behind the cloud relay) now binds to
  **127.0.0.1 / ::1 by default** instead of every network interface. Previously anyone on the same
  network could call every device tool (`execute_command`, `write_file`, …) without a credential.
- New `--host <addr>` to expose the server on another interface. Any non-loopback address requires a
  bearer token: pass `--token <value>`, or one is generated, printed once and saved to
  `~/.junis/config.json` (`local_host`, `local_port`, `local_token`). Every `POST /mcp` must then send
  `Authorization: Bearer <token>`; without it the answer is `401` with `WWW-Authenticate: Bearer`.
- Host-header check on every path (DNS-rebinding defence); CORS headers only for loopback origins;
  `POST /mcp` from a foreign browser Origin is refused (`403`). The mock OAuth endpoints are not served
  while a token is required (they minted tokens to anyone).
- `npx junis logout` now revokes the device token on the server (`POST /api/auth/device/revoke`; older
  servers answer 404 and the CLI says so), stops the background service and removes auto-start before
  clearing credentials. Previously it only deleted the local file while the daemon kept running and
  re-saved it on its next re-authentication.

### Changed
- The background service reads host/port/token from `~/.junis/config.json`, so a daemon started after
  `--port`/`--host` binds the same way (launchd/systemd/schtasks never forwarded flags).
- The printed endpoint shows the port actually bound.

### Fixed
- macOS allows binding `127.0.0.1:<port>` while another process listens on `*:<port>` (e.g. a local
  Next.js/React dev server on 3000) with no "address in use" error, so the loopback bind silently took over
  the browser's `localhost:<port>`. Before binding a loopback port the server now checks whether something
  already answers on `127.0.0.1`/`::1` and moves to the next port, like a real "in use" error.
- `logout`: the server answers `token_revoked: false` for device tokens issued before revocation support
  (no `jti`); the CLI now says the device was marked revoked but that token stays valid until it expires,
  instead of "Device token revoked". The revoke request has a 10 s timeout so a silent server cannot stall
  logout (local cleanup always runs).
- `logout` after the device was deleted in the web app: newer servers revoke the presented token
  first and answer `404 {"detail": "Device not found", "token_revoked": true}`; the CLI reports the token as
  revoked instead of "older server". A 404 without `token_revoked` is still treated as an older server.

### Migration
- Same-machine use (Claude Code, Cursor, … pointing at `http://localhost:<port>/mcp`) needs no change.
- To reach the server from another machine, start it with `--host <addr>` and send the printed token.

### Tests
- First test suite: `npm test` (Node's built-in runner via `tsx`, dev dependency only) covering binding,
  token enforcement, Host/Origin/CORS rules, config persistence, revoke and logout ordering.
