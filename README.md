# Skills

A [Paseo](https://paseo.sh) plugin that lists the agent skills available to an agent session, shows
where each one comes from, renders its `SKILL.md`, and invokes it.

Fork of the [`skills` plugin](https://github.com/gpambrozio/paseo-plugins/tree/main/skills) from
gpambrozio/paseo-plugins, under the MIT license; the original copyright is retained in
[LICENSE](LICENSE).

Works with every provider. Claude, Codex, and Hermes additionally get their skill files scanned
off disk, which is what gives a skill a source, a path, and a rendered body; every other provider
shows what its running session reports.

## Install

Requires the Paseo CLI, daemon, and app **0.11.0 or newer**. The daemon needs
`"pluginsEnabled": true` in its `config.json`.

```bash
paseo plugin add git:https://github.com/Eros-H/Skills.git
```

Or from a local checkout on the daemon host:

```bash
paseo plugin add /path/to/paseo-skills
```

The plugin is source only, and everything it imports at runtime the host provides. Plugin code is
trusted and unsandboxed: the server half reads the daemon machine's filesystem and the client half
runs inside the Paseo app. Read the source before installing this or any other plugin.

## Use

Press the **Skills** pill above an agent's composer — its badge counts what it will list. It opens
a popover over the composer with the agent's skills: pick one to read it and invoke it with
arguments, or press **Open tab** at its top right for the full Skills panel. The Command Center
reaches the same panel: focus a workspace tab holding an agent, press ⌘K, and pick **Skills**.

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
| `server/skills.ts`                  | RPC handlers; resolves the agent, dispatches by provider.   |
| `server/resolve/claude.ts`          | Claude project, repository, personal, and plugin skills.    |
| `server/resolve/codex.ts`           | Codex project, repository, personal, and admin skills.      |
| `server/resolve/repo-root.ts`       | Walks up for `.git`, and lists the directories in between.  |
| `server/resolve/skill-directory.ts` | Scans one `skills` directory, and a whole search path.      |
| `server/resolve/skill-entry.ts`     | Entry types, skill id construction, first-wins dedupe.      |
| `server/resolve/frontmatter.ts`     | `SKILL.md` frontmatter parsing.                             |
| `server/resolve/reported.ts`        | Splits session-reported entries discovery did not find.     |
| `client/browser.tsx`                | List, search, detail, invoke — drawn by the panel and the popover. |
| `client/panel.tsx`                  | The panel: the browser as a whole tab.                      |
| `client/popover.tsx`                | The pill's popover: the browser, plus a button to the panel. |
| `client/pill.tsx`                   | The composer pill and the registration loop that owns it.   |
| `client/skills-query.tsx`           | The `skills.list` query the panel and the pill share.       |

`docs/design.md` records why it is shaped this way. Read it before changing discovery.

## License

MIT — see [LICENSE](LICENSE).
