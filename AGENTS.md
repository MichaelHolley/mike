# eve Agent App

This project uses the eve framework. Before writing code, always read the relevant guide in `node_modules/eve/docs/`.

## Stack overview

### eve

The agent framework the app is built on. It owns the runtime: channels (HTTP session API, Discord), tool registration, and the Node server build shipped as a Docker image (`Dockerfile`). The model is served via OpenRouter. Source lives under `agent/`; Guides are in `node_modules/eve/docs/`.

### Discord Gateway relay

Discord mentions, DMs and thread replies arrive only over the Gateway WebSocket, so `relay/main.ts` — eve's experimental `runDiscordGatewayRelay` — runs as a second container (`relay/Dockerfile`) and forwards them to the agent over HTTP. It is not part of the agent: it runs as plain `node` and installs from the root `package.json` and lockfile so its eve version always matches the agent's. Exactly one relay may run per bot. Leave the Discord channel's `onCommand`/`onAnswers`/`onMessage` hooks unset; the defaults are what keep approval buttons working.

### SQLite

Memory lives in one SQLite file (`DATABASE_PATH`, default `./data/mike.db`) via Node's built-in `node:sqlite` — no native dependency, no extra service. `agent/lib/db.ts` owns the connection (lazy singleton, WAL), the schema and the shared search helpers. Schema changes go in as a new entry appended to its `MIGRATIONS` array; never edit an entry that has shipped, since `PRAGMA user_version` records which ones already ran.

## Workspace structure

`agent/tools/` and `agent/lib/` are grouped by domain — `github/`, `memory/`. Add a new tool to the folder for its domain; add a new domain as a new folder in both places. The only files at the `agent/tools/` root are `disableTool()` stubs for eve's sandbox built-ins (`bash`, `edit_file`, `read_file`, `write_file`); they must keep the built-in's name to override it, and keeping them lets the Docker image skip the sandbox.

```
agent/
├── agent.ts                 # model + context window
├── instructions.md          # static prompt
├── channels/                # discord, eve HTTP
├── instrumentation/         # startup checks
├── tools/{github,memory}/
└── lib/
    ├── {github,memory}/   # domain helpers
    ├── db.ts              # shared: connection, migrations, search helpers
    └── model-config.ts    # shared
relay/                       # Discord Gateway relay (separate process + image)
```

Code shared by two domains goes at the `lib/` root, not inside one of them — burying it makes one domain depend on another.

**Any tool that deletes something needs approval**, so a person confirms before the call runs. Every tool with approval sets `approval: { request: always(), prompt }` (`always` from `eve/tools/approval`), and the `prompt` names the affected item and what will happen to it. Discord shows only the prompt, not the tool input, and posts only its first 2000 characters.

**Tool names come from the path.** eve discovers `agent/tools/` recursively and derives the model-facing slug as the path under `tools/` with `/` replaced by `-`, so `tools/github/read_issue.ts` is called `github-read_issue`. Renaming or moving a tool file renames the tool the model sees: update `instructions.md` and any cross-tool mentions inside other tools' `description` fields in the same change. Verify with `npx eve info` (expect 0 diagnostics) and check the slugs in `.eve/compile/compiled-agent-manifest.json`.

## Imports

Every internal import uses the `#` subpath alias — no relative imports inside `agent/`:

```ts
import { getOwner } from "#lib/github/owner.js";   // yes
import { getOwner } from "../../lib/github/owner.js";  // no
import { getOwner } from "./owner.js";                 // no, even for a sibling
```

`#*` maps to `agent/*` via `package.json#imports`. Keep the `.js` extension: the `#*.js` → `./agent/*.ts` entry is what lets a `.js` specifier resolve to the real `.ts` file, under both eve's bundler and bare `node` (which strips types natively but never rewrites `.js` to `.ts` for relative specifiers — hence no relative imports, siblings included).

## Testing

This project has no automated tests and none are expected. Don't add a test
runner, test files or evals, and don't propose them in plans or follow-ups.

Verify a change with `pnpm typecheck` and `npx eve info` (expect 0
diagnostics). Anything touching a channel, tool or prompt gets exercised in
Discord by hand.

## Documentation

When a feature is added, removed or changed, update `README.md` (and any affected docs) in the same change.