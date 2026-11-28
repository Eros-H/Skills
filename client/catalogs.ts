import type { CatalogId } from "../shared/catalog";

/**
 * What tells the two lists apart on screen. Everything else — the browser, the
 * popover, the panel, the pill — is one implementation that takes one of these.
 *
 * `id` does three jobs: it picks the list out of `skills.list`, and it is both
 * the panel id and the composer pill id, so **Open tab** always lands on the tab
 * of the pill it was pressed in.
 */
export interface Catalog {
  id: CatalogId;
  title: string;
  /** A Lucide name the host resolves; an unknown one load-fails the plugin. */
  icon: string;
  keywords: readonly string[];
  searchPlaceholder: string;
  backLabel: string;
  emptyMessage: string;
  noMatchMessage: string;
}

export const SKILLS: Catalog = {
  id: "skills",
  title: "Skills",
  icon: "Sparkles",
  keywords: ["skill", "skills", "agent skills"],
  searchPlaceholder: "Search skills",
  backLabel: "← All skills",
  emptyMessage: "No skills found.",
  noMatchMessage: "No skills match that search.",
};

export const COMMANDS: Catalog = {
  id: "commands",
  title: "Commands",
  icon: "SquareSlash",
  keywords: ["command", "commands", "slash commands"],
  searchPlaceholder: "Search commands",
  backLabel: "← All commands",
  emptyMessage: "No commands found.",
  noMatchMessage: "No commands match that search.",
};

export const CATALOGS: readonly Catalog[] = [SKILLS, COMMANDS];
