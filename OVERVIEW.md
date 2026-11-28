Skills Enhanced lists the agent skills and the session commands available to an agent, shows where each one comes from, renders a skill's `SKILL.md`, and invokes either with optional arguments.

It builds on the [Skills plugin](https://github.com/gpambrozio/paseo-plugins/tree/main/skills) from gpambrozio/paseo-plugins and adds:

- **Separate Skills and Commands.** Session commands such as `/clear` and `/compact` get their own composer pill, popover, tab and Command Center item instead of sharing the skills list.
- **Collapsible, reorderable type sections.** Entries are grouped into Project, Repository, Personal, Admin, Plugin and Built-in sections with distinct coloured pills; collapse any section or drag sections into your preferred order, persisted per device.

Its plugin id is `paseo-skills`, so it can be installed alongside the original Skills plugin.

## How it works

Press the **Skills** or **Commands** pill above an agent's composer; its badge shows how many entries it lists. The popover lets you search, collapse or reorder type sections, open an entry, add arguments and press **Invoke**. **Open tab** opens the same list as a full workspace tab, which also shows a skill's path and its whole `SKILL.md`. Both tabs are also available from the Command Center.

It works with every provider. For Claude, Codex, Hermes and Antigravity agents it scans skill directories on the daemon host, which gives each skill a type, a path and a rendered body. For other providers it lists what the running session reports.

## Setup

Requires Paseo 0.18.1 or newer on the daemon and the app. No accounts or tokens are required; section order and collapse state are saved locally per device.

## Data access

- Reads `SKILL.md` files on the daemon host: project, repository and personal skill directories for Claude (including installed Claude plugins), Codex, Hermes and Antigravity, plus the system Codex skills directory.
- Asks the live agent session for the skills and commands it reports.
- Invoking sends `/<name> <arguments>` to the agent as an ordinary message, which reaches the agent's provider like any other prompt. The plugin does not run skills itself, write files, store data or make network requests of its own.

Independently maintained; not an official Paseo product.
