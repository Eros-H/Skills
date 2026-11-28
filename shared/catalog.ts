/**
 * What the two browsers list, as one flat model: which entries belong to Skills
 * and which to Commands, the type each row carries, the search, and the type
 * sections the rows are grouped into — including the order the user dragged
 * those sections into.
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

/**
 * Every type a row can carry, in the order its section takes until the user
 * drags one: what the agent was given for this project first, what every
 * session has anyway last.
 */
export const CATALOG_TYPES = [
  "project",
  "repository",
  "personal",
  "admin",
  "plugin",
  "built-in",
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

/** Entries whose name or description holds the search, ignoring case. */
export function searchEntries(entries: readonly CatalogEntry[], search: string): CatalogEntry[] {
  const term = search.trim().toLowerCase();
  if (term.length === 0) return [...entries];
  return entries.filter(
    (entry) =>
      entry.name.toLowerCase().includes(term) || entry.description.toLowerCase().includes(term),
  );
}

function isCatalogType(value: string): value is CatalogType {
  return (CATALOG_TYPES as readonly string[]).includes(value);
}

/**
 * The full section order from what settings stored. The stored list is device
 * state written by an older or newer build, so it is read as untrusted: unknown
 * names and repeats are dropped, and any type it does not mention — one added
 * since it was saved — is appended in `CATALOG_TYPES` order.
 */
export function resolveTypeOrder(stored: readonly string[]): CatalogType[] {
  const order: CatalogType[] = [];
  stored.forEach((value) => {
    if (isCatalogType(value) && !order.includes(value)) order.push(value);
  });
  CATALOG_TYPES.forEach((type) => {
    if (!order.includes(type)) order.push(type);
  });
  return order;
}

export interface TypeSection {
  type: CatalogType;
  entries: CatalogEntry[];
}

/** One section per type that holds an entry, in `order`; each keeps its entries' order. */
export function groupByType(
  entries: readonly CatalogEntry[],
  order: readonly CatalogType[],
): TypeSection[] {
  return order
    .map((type) => ({ type, entries: entries.filter((entry) => entry.type === type) }))
    .filter((section) => section.entries.length > 0);
}

/** `keys` with `moved` taken out and put back at `targetIndex`, clamped to the ends. */
export function moveKeyToIndex<Key>(keys: readonly Key[], moved: Key, targetIndex: number): Key[] {
  const rest = keys.filter((key) => key !== moved);
  const clamped = Math.max(0, Math.min(targetIndex, rest.length));
  return [...rest.slice(0, clamped), moved, ...rest.slice(clamped)];
}

/**
 * The full order after a drag. A drag only sees the sections on screen, and a
 * list holds only some types, so `targetIndex` is a position among `visible`.
 * The visible types are reordered among themselves and written back into the
 * slots they already held, which leaves every hidden type exactly where it was
 * — dragging Built-in above Project in Commands must not reshuffle Personal for
 * Skills.
 */
export function reorderTypes(
  order: readonly CatalogType[],
  visible: readonly CatalogType[],
  moved: CatalogType,
  targetIndex: number,
): CatalogType[] {
  const reordered = moveKeyToIndex(visible, moved, targetIndex);
  let next = 0;
  return order.map((type) => (visible.includes(type) ? reordered[next++] : type));
}

const MAX_EDGE_THRESHOLD = 48;

/**
 * Drop trigger Y for each sibling section, in screen order (excluding the
 * dragged section). For a short or collapsed sibling this is its vertical
 * centre; for a tall expanded sibling it stays within 48px of the edge the
 * dragged header enters from, so reordering past a long section works even
 * inside a short popover.
 */
export function siblingDropThresholds(
  boxes: readonly { top: number; height: number }[],
  originalIndex: number,
): number[] {
  return boxes.flatMap((box, index) => {
    if (index === originalIndex) return [];
    const inset = Math.min(box.height / 2, MAX_EDGE_THRESHOLD);
    return [index < originalIndex ? box.top + box.height - inset : box.top + inset];
  });
}

/**
 * Where a dragged item lands among its siblings: the number of sibling
 * thresholds the pointer has passed. `thresholds` excludes the item itself and
 * is in screen order.
 */
export function dropIndex(thresholds: readonly number[], pointerY: number): number {
  return thresholds.filter((threshold) => pointerY > threshold).length;
}
