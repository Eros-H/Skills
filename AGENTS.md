status: canonical

# Skills Enhanced

- Repo class: public (`https://github.com/Eros-H/Skills-Enhanced`).
- Working branch: `main`.
- Text language for commits, PRs, UI, and docs: English.
- Author for commits: `Eros-H <ehrodm@gmail.com>`; no co-author line.
- Keep runtime boundaries strict per Paseo's plugin compiler:
  - `client/` and `index.client.tsx`: app only (no `node:*` or `server/` imports).
  - `server/` and `index.server.ts`: daemon Node runtime only (no `client/` or React imports).
  - `shared/`: zod contracts and pure helpers only.
- Verify changes with `npm run typecheck && npm test` before committing or reloading the installed plugin.
- **Upstream pulls**: this repo is the `skills/` subtree of `gpambrozio/paseo-plugins` (remote
  `upstream`). Pull with
  `git fetch upstream main && git checkout --detach upstream/main && git subtree split --prefix=skills HEAD -b upstream-skills && git checkout <branch> && git merge upstream-skills`.
  The split is deterministic, so already-merged history re-splits to the same SHAs.

A Paseo plugin that lists the agent skills and the session commands available to an agent session,
shows where each one comes from, renders a skill's `SKILL.md`, and invokes either.

Discovery reads the filesystem, and that is why the design looks the way it does: two of the three
goals — source and rendered body — need the `SKILL.md` itself, which the live session cannot supply.
`agent.commands()` asks the session what it loaded and is used additively, for the built-in and
bundled entries that live on no scannable path. It carries only a name, a description, and an
argument hint. It answers for every provider, which is why the panel has no "unsupported provider"
state: `scanned` records whether discovery walked a directory, and nothing more.

Do not edit the Paseo host from here. Adding `agent.commands()` upstream (getpaseo/paseo#3719) was a
deliberate exception, taken because no plugin-side workaround exists for skills compiled into an
agent binary. Read the host's checkout to understand it; treat another change to it as a decision to
argue for, not a step to take.

## Orientation

| Doc                        | What's in it                                                              |
| -------------------------- | ------------------------------------------------------------------------- |
| `README.md`                | Install, the dev loop, and what each file owns.                           |
| `OVERVIEW.md`              | The paseo.sh/plugins listing page; no install commands allowed in it.      |
| `docs/design.md`           | Why it is shaped this way, and what it deliberately does not do.          |
| `docs/execution-ledger.md` | Every decision taken while building it, and what each costs if it's wrong. |

Read `docs/design.md` before changing discovery. Its Limitations section is load-bearing — three
entries there exist because a reviewer proved the code was wrong about the real world.

## Shared plugin constraints

Nothing catches these at compile time:

- **Colour comes from `theme.colors`, never a literal.** The tokens are `surface0`, `surface1`,
  `surface2`, `foreground`, `foregroundMuted`, `border`, `accent`, `accentForeground`,
  `statusSuccess`, `statusWarning`, `statusDanger`. Any other name renders as undefined at runtime.
- **`icon` and `<Icon name>` take a Lucide component name**, resolved by the host's own
  `lucide-react-native`. An unknown name load-fails the contribution when it registers; a host
  `<Icon name>` with an unknown name draws nothing.
- **No closure inside a `for (let|const … of …)` body in `client/` or `shared/`.** Hermes's eval
  compiler does not give each iteration its own binding, so on iOS/Android the closure sees the
  loop's final value. Use `.map` when a callback must capture the element.
- **Relative imports are extensionless** — `./frontmatter`, not `./frontmatter.js`.
- **`server/sdk-types.ts` is the guard that the SDK types resolved.** Nothing reachable imports it,
  which is why it may import `@getpaseo/client`; don't delete it.
- **Pin `@getpaseo/plugin`, `@getpaseo/client`, and `@getpaseo/protocol` exactly and together**
  (`npm install @getpaseo/plugin@<v> @getpaseo/client@<v> @getpaseo/protocol@<v>`); re-pin only
  when the plugin needs a newer API, and never to a prerelease.
- **Never restart the daemon** — it manages the user's running agents.
- **A failed reload stays failed.** Paseo does not restore the previous code.

## Gotchas

- **The plugin id is `paseo-skills`**, deliberately different from upstream's `skills` so both
  can be installed side by side; every CLI command uses `paseo-skills`.
- **Codex scans `.agents/skills`, not `.codex/skills`.** Its documented search path is
  `<dir>/.agents/skills` for every dir from cwd to the repo root, then `~/.agents/skills`, then
  `/etc/codex/skills`. `.codex/skills` is read one rank lower only because older Codex builds read
  it, Paseo before 0.11.0-beta.2 synced its orchestration skills there, and Paseo since leaves a
  copy there in place when the user edited it — it now writes only `~/.agents` and `~/.claude`.
  Paseo's own `listCodexSkills` is stale on this; do not "fix" the resolver back to matching it.
- **A source kind lives in three files.** `SkillSourceKind` (`server/resolve/skill-entry.ts`), the
  zod enum (`shared/skills.ts`), and `SOURCE_TYPES` (`shared/catalog.ts`), which maps each kind to
  the type a row shows. The first two disagreeing fails validation at runtime; the third is keyed
  by the zod enum's type, so a kind missing from it fails the typecheck. A new *type* also needs
  its place in `CATALOG_TYPES` there — that array is the order of both the list and the filter —
  and its label in `client/source-type.tsx`.
- **Skills and Commands are one implementation, taken twice.** A `Catalog` (`client/catalogs.ts`)
  is the whole difference: which list it reads out of `skills.list`, its title, its icon and its
  nouns. Its `id` is at once the list, the panel id and the composer pill id, which is what makes
  **Open tab** land on the tab of the pill it was pressed in. The browser, the popover, the panel
  and the pill registration all take a catalog; a change to one list that is not a `Catalog` field
  is a change to both.
- **What goes in which list, and how it is typed, ordered, counted and filtered, is
  `shared/catalog.ts`** — pure, and the only place those rules live. The browser's rows, the
  filter's counts and the pill's badge all read it, so the badge always equals the number of rows
  its own list holds. Commands are the session-reported entries the provider classified as
  commands; Skills are everything else.
- **Claude plugin scoping keys on `projectPath`, not on `scope`.** Real manifests carry
  `scope: "local"` entries that are per-project. An entry with a `projectPath` applies only inside
  it; one without applies everywhere.
- **Do not apply `unquote()` to block-scalar continuation lines** in `server/resolve/frontmatter.ts`.
  Block scalar content is literal YAML, quotes included; stripping them corrupts real skills.
- **`agent.commands()` is detected structurally, not trusted from the types.** The `paseo` object
  comes from the daemon's bundled client, not this folder's `node_modules`, so what the types
  declare and what the object has are two different questions. `requirements.paseo: ">=0.11.0"` now
  guarantees a daemon well past the `0.7.0-beta.2` that added the method, so `supportsCommands()` in
  `server/resolve/reported.ts` is belt and braces rather than load-bearing — but it costs one
  `typeof` and it documents that the boundary is a runtime one. Keep it.
- **Nothing in Paseo enumerates registered panels.** `addWorkspacePanel` registers the tab type
  only; each panel is reachable because its Command Center item and its pill's popover (its **Open
  tab** button) both call `openPanel`. Remove both and the panel exists but cannot be opened.
- **The panel and the pill's popover are one browser.** `client/browser.tsx` owns the list, the
  search, the type filter, both detail screens and the invoke; the panel and the popover only frame
  it and say what happens after a send — the panel moves to the agent's tab, the popover calls
  `close()`. The popover is a host surface that already scrolls and pads, so `frame="popover"`
  draws a plain `View`; a `ScrollView` inside it would fight the host's for the gesture. Its size
  is the host's: 280–420 wide and at most 440 tall, hardcoded in the app, with no size field in the button
  descriptor to raise it. The popover's skill detail also leaves out the path and **Copy path**,
  which only the tab shows.
- **The popover's pages share the host's one scroll offset**, and no plugin API moves it. A detail
  opened from far down the list would keep the list's offset and open with its back link and
  Invoke out of view, so `detailLines` caps the popover's detail (description and `SKILL.md`
  excerpt) to fit inside the 440-point surface: with nothing left to scroll, the offset falls back
  to the top. Anything added to that detail has to keep it under that height.
- **The type filter's menu is drawn in the flow, not floated.** It sits under the search row and
  pushes the list down. The popover clips what leaves it and is only as tall as its content, so a
  floating menu over a two-row list would lose its lower options.
- **A row's type pill is as tall as the name's line.** `TITLE_LINE_HEIGHT` in `client/browser.tsx`
  is both the name's `lineHeight` and the pill's `height`. The argument hint nested in the name
  uses a smaller line height on purpose: a second font on the same baseline otherwise stretches
  the line past the pill.
- **A send outlives the screen that started it.** The user can go back, pick another skill, or
  close and reopen the popover before `send` answers, and the popover's `close()` is not scoped to
  one opening. `sendInvocation` (`client/invoke.ts`) reports success only while the detail that
  sent it is still mounted, and a failure nobody can see any more goes to a toast. Content props carry `close()` but no `openPanel`, so `contributePills` hands the popover
  the call its **Open tab** button makes. Updating the pill's `label` leaves an open popover open;
  changing `behavior`, hiding or disabling it closes it.
- **The pill's registration loop *is* the client entry.** Before 0.8 it was a callback handed to
  `addClientSide`; now `index.client.tsx` runs in the app directly and calls `contributePills`,
  returning its cleanup as the entry's. The `paseo-plugin.d.ts` shim that used to type all of this
  by hand is gone — `@getpaseo/plugin` is a real dependency, so a new host API needs no declaration
  written first.
- **A composer pill is a description, not a component.** `addComposerPill` takes
  `{ id, workspaceId, agentId, button }`, where `button` is a `title`, an `icon`, an optional
  `label` and a `behavior` — and it returns `{ update, remove }`, not a cleanup function. The
  0.8.0-beta.1 SDK typed the older `{ title, Component, onPress }` shape instead, which the released
  0.8.0 app rejects, so the pill silently never registered. **Track the daemon's exact version**;
  a beta of the SDK is not the release.
- **The count reaches the label through the icon.** A declarative button has no render to hang a
  query on, so `client/pill.tsx` makes `button.icon` a component, runs `useSkillsQuery` there, and
  calls `update({ label })` from an effect. That is what keeps the badge's `skills.list` call
  bounded to visible agents: `contributePills` registers pills for every agent on the host, but
  the host mounts them only when that agent's composer is on screen. Fetching the count at
  registration instead would scan for every agent that exists. An agent's Skills and Commands
  pills use the same query key, so the two badges cost one scan.
- **`button.id` must match `/^[a-z][a-z0-9-]*$/`**, which is stricter than the RPC name pattern —
  no dots. Registering the same id twice for one agent throws `Duplicate plugin button`, which is
  the other reason `addPills` returns early rather than re-registering. It registers and removes
  an agent's pills as one set, so the agent-following code never counts pills.
- **On Paseo 0.9, `agents.subscribe()` requests nothing.** It only adds a local listener to
  observations this API instance opened with `agents.list({ subscribe: {} })`; a bare
  `subscribe()` plus a one-shot `list()` seed misses every agent created afterwards. The pill
  therefore opens its own observation through `client/agents.ts` and rebuilds from its snapshots,
  which arrive on first connect and after every reconnect. A 0.8 client must not send `subscribe`
  at all — the daemon keeps one agents subscription slot per legacy connection, last query wins,
  so the plugin would evict the app's own subscription. `canObserveAgents()` picks the path before
  any request by feature-detecting `observeEvents`, which shipped with observations in
  `0.9.0-beta.1`.
