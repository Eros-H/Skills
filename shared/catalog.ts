/**
 * What the two browsers list, as one flat model: which entries belong to Skills
 * and which to Commands, the type each row carries, the per-type counts the
 * filter offers, and the type-and-search filter itself.
 *
 * Pure on purpose — no React, no Node — so the panel, the popover and the pill's
 * badge all read the same answer, and vitest can check it without an app.
 */
import type { z } from "zod";

import type { listSkills } from "./skills";

export type SkillsResult = z.infer<(typeof listSkills)["output"]>;
type SourceKind = SkillsResult["skills"][number]["source"]["kind"];

/** The two lists. Each has its own pill, popover, tab and Command Center item. */
export type CatalogId = "skills" | "commands";

/** Every type a row can carry, in the order the list and the filter show them. */
export const CATALOG_TYPES = [
  "built-in",
  "project",
  "repository",
  "personal",
  "admin",
  "plugin",
] as const;

export type CatalogType = (typeof CATALOG_TYPES)[number];

// Keyed by the zod enum's own type, so a source kind added there without a type
// here fails the typecheck instead of sorting somewhere arbitrary.
const SOURCE_TYPES: Record<SourceKind, CatalogType> = {
  project: "project",
  repo: "repository",
  personal: "personal",
  admin: "admin",
  plugin: "plugin",
};

export interface CatalogEntry {
  /** Unique within one catalog; what a row and a selection are addressed by. */
  key: string;
  name: string;
  description: string;
  type: CatalogType;
  /**
   * A discovered skill has a `SKILL.md` that `skills.read` can fetch. A reported
   * entry is only what the session said about itself: a name, a description and
   * an argument hint.
   */
  detail:
    | { kind: "file"; skillId: string; userInvocable: boolean }
    | { kind: "reported"; argumentHint: string };
}

type Reported = SkillsResult["reported"]["skills"][number];

// A skill id starts with its source kind, which is never `reported`, and the
// server keeps reported names unique across both buckets — so keys cannot clash.
function reportedEntry(entry: Reported): CatalogEntry {
  return {
    key: `reported:${entry.name}`,
    name: entry.name,
    description: entry.description,
    type: "built-in",
    detail: { kind: "reported", argumentHint: entry.argumentHint },
  };
}

function byTypeThenName(a: CatalogEntry, b: CatalogEntry): number {
  const rank = CATALOG_TYPES.indexOf(a.type) - CATALOG_TYPES.indexOf(b.type);
  return rank !== 0 ? rank : a.name.localeCompare(b.name);
}

/**
 * One catalog's rows, ordered by type and then by name.
 *
 * Skills are the skills found on disk plus the ones only the session reported;
 * Commands are the session controls the provider classified as commands. Nothing
 * appears in both.
 */
export function catalogEntries(data: SkillsResult, catalog: CatalogId): CatalogEntry[] {
  if (catalog === "commands") {
    return data.reported.commands.map(reportedEntry).sort(byTypeThenName);
  }
  const discovered = data.skills.map(
    (skill): CatalogEntry => ({
      key: skill.id,
      name: skill.name,
      description: skill.description,
      type: SOURCE_TYPES[skill.source.kind],
      detail: { kind: "file", skillId: skill.id, userInvocable: skill.userInvocable },
    }),
  );
  return [...discovered, ...data.reported.skills.map(reportedEntry)].sort(byTypeThenName);
}

export interface TypeCounts {
  total: number;
  /** Only the types that have at least one entry, in `CATALOG_TYPES` order. */
  types: Array<{ type: CatalogType; count: number }>;
}

export function countByType(entries: readonly CatalogEntry[]): TypeCounts {
  const types = CATALOG_TYPES.map((type) => ({
    type,
    count: entries.filter((entry) => entry.type === type).length,
  })).filter(({ count }) => count > 0);
  return { total: entries.length, types };
}

/**
 * The type filter actually in force. A refetch can remove the last entry of the
 * selected type; the filter then falls back to everything rather than leaving
 * the user on an empty list with no option to explain it.
 */
export function activeType(counts: TypeCounts, selected: CatalogType | null): CatalogType | null {
  return counts.types.some(({ type }) => type === selected) ? selected : null;
}

/** Entries of one type (`null` is every type) whose name or description holds the search. */
export function filterEntries(
  entries: readonly CatalogEntry[],
  filter: { type: CatalogType | null; search: string },
): CatalogEntry[] {
  const term = filter.search.trim().toLowerCase();
  return entries.filter(
    (entry) =>
      (filter.type === null || entry.type === filter.type) &&
      (term.length === 0 ||
        entry.name.toLowerCase().includes(term) ||
        entry.description.toLowerCase().includes(term)),
  );
}
