# Skills Enhanced

A [Paseo](https://paseo.sh) plugin that lists the agent skills and the session commands available
to an agent session, shows where each one comes from, renders a skill's `SKILL.md`, and invokes
either.

![Skills Enhanced: the Skills tab with its type filter open, beside the Commands tab](assets/screenshot.png)

Skills Enhanced is a fork of the [`skills` plugin](https://github.com/gpambrozio/paseo-plugins/tree/main/skills)
from gpambrozio/paseo-plugins, under the MIT license; the original copyright is retained in
[LICENSE](LICENSE). On top of upstream it gives session commands their own pill, popover, tab and
Command Center item, shows a type pill on every row, and adds a filter that narrows a list to one
type. Its plugin id is `paseo-skills`, distinct from upstream's `skills`, so both can be installed
side by side.

Works with every provider. Claude, Codex, and Hermes additionally get their skill files scanned
off disk, which is what gives a skill a source, a path, and a rendered body; every other provider
shows what its running session reports.

## Install

Requires the Paseo CLI, daemon, and app **0.11.0 or newer**. The daemon needs
`"pluginsEnabled": true` in its `config.json`.

```bash
paseo plugin add git:https://github.com/Eros-H/Skills-Enhanced.git
```

Or from a local checkout on the daemon host:

```bash
paseo plugin add /path/to/Skills-Enhanced
```

The plugin is source only, and everything it imports at runtime the host provides. Plugin code is
trusted and unsandboxed: the server half reads the daemon machine's filesystem and the client half
runs inside the Paseo app. Read the source before installing this or any other plugin.

## Use

Press the **Skills** pill above an agent's composer — its badge counts what it will list. It opens
a popover over the composer with the agent's skills: pick one to read it and invoke it with
arguments, or press **Open tab** at its top right for the full Skills panel. The Command Center
reaches the same panel: focus a workspace tab holding an agent, press ⌘K, and pick **Skills**.

The **Commands** pill beside it does the same for the session commands the agent reports — `/clear`,
`/compact` and the like — with its own popover, tab, and Command Center item.

Every row carries its type: Built-in, Project, Repository, Personal, Admin, or Plugin. The button
beside the search field filters the list to one of the types it holds.

## Development

```bash
npm install
npm run typecheck
npm test                           # vitest, resolvers only
paseo plugin reload paseo-skills   # after any source change
paseo plugin logs paseo-skills     # load errors and stderr
```

A failed reload stays failed; Paseo does not restore the previous code.

## Layout

| File                                | Owns                                                       |
| ----------------------------------- | ---------------------------------------------------------- |
| `index.client.tsx`                  | Client wiring: the panel, the Command Center item, the pills. |
| `index.server.ts`                   | Server wiring: the two RPC handlers.                        |
| `shared/skills.ts`                  | zod RPC contracts, imported by both runtimes.               |
| `shared/catalog.ts`                 | Which entries are Skills and which Commands; row types, counts, filtering. |
| `server/skills.ts`                  | RPC handlers; resolves the agent, dispatches by provider.   |
| `server/resolve/claude.ts`          | Claude project, repository, personal, and plugin skills.    |
| `server/resolve/codex.ts`           | Codex project, repository, personal, and admin skills.      |
| `server/resolve/repo-root.ts`       | Walks up for `.git`, and lists the directories in between.  |
| `server/resolve/skill-directory.ts` | Scans one `skills` directory, and a whole search path.      |
| `server/resolve/skill-entry.ts`     | Entry types, skill id construction, first-wins dedupe.      |
| `server/resolve/frontmatter.ts`     | `SKILL.md` frontmatter parsing.                             |
| `server/resolve/reported.ts`        | Splits session-reported entries discovery did not find.     |
| `client/catalogs.ts`                | What tells Skills and Commands apart: list, title, icon, nouns. |
| `client/browser.tsx`                | List, search, type filter, detail, invoke — drawn by every panel and popover. |
| `client/source-type.tsx`            | The row's type pill, and the type filter's button and menu. |
| `client/panel.tsx`                  | A catalog's panel: the browser as a whole tab.              |
| `client/popover.tsx`                | A pill's popover: the browser, plus a button to its panel.  |
| `client/pill.tsx`                   | The composer pills and the registration loop that owns them. |
| `client/skills-query.tsx`           | The `skills.list` query every panel, popover and pill shares. |

`OVERVIEW.md` is the listing page on [paseo.sh/plugins](https://paseo.sh/plugins); `assets/` holds
its icon and screenshot. `docs/design.md` records why it is shaped this way. Read it before changing discovery.

## License

MIT — see [LICENSE](LICENSE).
