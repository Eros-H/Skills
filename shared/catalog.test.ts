import { describe, expect, test } from "vitest";

import { BrowserPrefsSchema } from "./browser-settings";
import {
  CATALOG_TYPES,
  catalogEntries,
  dropIndex,
  groupByType,
  moveKeyToIndex,
  reorderTypes,
  resolveTypeOrder,
  searchEntries,
  siblingDropThresholds,
  type SkillsResult,
} from "./catalog";

type Skill = SkillsResult["skills"][number];

function discovered(name: string, kind: Skill["source"]["kind"], description = ""): Skill {
  const dir = `/fixtures/${kind}/skills`;
  return {
    id: `${kind}:${dir}:${name}`,
    name,
    description,
    source: { kind, label: kind, dir },
    path: `${dir}/${name}/SKILL.md`,
    userInvocable: true,
    status: "discovered",
  };
}

function reported(name: string, description = "") {
  return { name, description, argumentHint: "" };
}

function result(parts: {
  skills?: Skill[];
  reportedSkills?: ReturnType<typeof reported>[];
  reportedCommands?: ReturnType<typeof reported>[];
}): SkillsResult {
  return {
    provider: "claude",
    scanned: true,
    cwd: "/fixtures/workspace",
    skills: parts.skills ?? [],
    reported: {
      available: true,
      error: null,
      skills: parts.reportedSkills ?? [],
      commands: parts.reportedCommands ?? [],
    },
  };
}

const everything = result({
  skills: [
    discovered("zeta", "plugin"),
    discovered("deploy", "project", "Ships the current branch"),
    discovered("lint", "repo"),
    discovered("notes", "personal", "Takes notes"),
    discovered("audit", "admin"),
  ],
  reportedSkills: [reported("review", "Reviews a diff"), reported("batch")],
  reportedCommands: [reported("usage", "Shows session usage"), reported("clear")],
});

describe("catalogEntries", () => {
  test("gives each discovered skill the type of its source", () => {
    const types = Object.fromEntries(
      catalogEntries(everything, "skills").map((entry) => [entry.name, entry.type]),
    );
    expect(types).toMatchObject({
      deploy: "project",
      lint: "repository",
      notes: "personal",
      audit: "admin",
      zeta: "plugin",
    });
  });

  test("lists session-reported skills in Skills as built-in", () => {
    const builtIn = catalogEntries(everything, "skills").filter(
      (entry) => entry.type === "built-in",
    );
    expect(builtIn.map((entry) => entry.name)).toEqual(["batch", "review"]);
  });

  test("lists session-reported commands in Commands and nowhere else", () => {
    const skills = catalogEntries(everything, "skills").map((entry) => entry.name);
    const commands = catalogEntries(everything, "commands");
    expect(commands.map((entry) => entry.name)).toEqual(["clear", "usage"]);
    expect(commands.every((entry) => entry.type === "built-in")).toBe(true);
    expect(skills).not.toContain("clear");
    expect(skills).not.toContain("usage");
    expect(commands.map((entry) => entry.name)).not.toContain("review");
  });

  test("orders rows by type, project first and built-in last, then by name", () => {
    expect(catalogEntries(everything, "skills").map((entry) => entry.name)).toEqual([
      "deploy",
      "lint",
      "notes",
      "audit",
      "zeta",
      "batch",
      "review",
    ]);
  });

  test("keeps what a detail screen needs to read or run an entry", () => {
    const entries = catalogEntries(
      result({
        skills: [{ ...discovered("deploy", "project"), userInvocable: false }],
        reportedSkills: [{ ...reported("review"), argumentHint: "[pr]" }],
      }),
      "skills",
    );
    const deploy = entries.find((entry) => entry.name === "deploy");
    const review = entries.find((entry) => entry.name === "review");
    expect(deploy?.detail).toEqual({
      kind: "file",
      skillId: "project:/fixtures/project/skills:deploy",
      userInvocable: false,
    });
    expect(review?.detail).toEqual({ kind: "reported", argumentHint: "[pr]" });
    expect(new Set(entries.map((entry) => entry.key)).size).toBe(entries.length);
  });
});

describe("searchEntries", () => {
  const entries = catalogEntries(
    result({
      skills: [
        discovered("deploy", "project", "Ships the current branch"),
        discovered("notes", "personal", "Takes review notes"),
      ],
      reportedSkills: [reported("review", "Reviews a diff"), reported("batch")],
    }),
    "skills",
  );
  const names = (search: string) => searchEntries(entries, search).map((entry) => entry.name);

  test("returns everything for a blank search", () => {
    expect(names("  ")).toEqual(["deploy", "notes", "batch", "review"]);
  });

  test("searches names and descriptions, ignoring case", () => {
    expect(names("REVIEW")).toEqual(["notes", "review"]);
  });
});

describe("resolveTypeOrder", () => {
  test("defaults to project first and built-in last", () => {
    expect(resolveTypeOrder([])).toEqual([...CATALOG_TYPES]);
    expect(CATALOG_TYPES[0]).toBe("project");
    expect(CATALOG_TYPES.at(-1)).toBe("built-in");
  });

  test("keeps a stored order, dropping unknown names and repeats, appending missing types", () => {
    expect(resolveTypeOrder(["built-in", "gone", "plugin", "built-in"])).toEqual([
      "built-in",
      "plugin",
      "project",
      "repository",
      "personal",
      "admin",
    ]);
  });

  test("reads a document saved by another build", () => {
    const prefs = BrowserPrefsSchema.parse({ typeOrder: ["built-in", "future-type"] });
    expect(resolveTypeOrder(prefs.typeOrder)[0]).toBe("built-in");
    expect(prefs.collapsed).toEqual({ skills: [], commands: [] });
  });
});

describe("groupByType", () => {
  const entries = catalogEntries(everything, "skills");

  test("makes one section per type present, in the given order, keeping row order", () => {
    const sections = groupByType(entries, resolveTypeOrder(["built-in", "plugin"]));
    expect(sections.map((section) => section.type)).toEqual([
      "built-in",
      "plugin",
      "project",
      "repository",
      "personal",
      "admin",
    ]);
    expect(sections[0].entries.map((entry) => entry.name)).toEqual(["batch", "review"]);
    expect(sections.reduce((sum, section) => sum + section.entries.length, 0)).toBe(
      entries.length,
    );
  });

  test("leaves out types with nothing in them", () => {
    const commands = catalogEntries(everything, "commands");
    expect(groupByType(commands, [...CATALOG_TYPES]).map((section) => section.type)).toEqual([
      "built-in",
    ]);
    expect(groupByType([], [...CATALOG_TYPES])).toEqual([]);
  });
});

describe("reordering sections", () => {
  test("moveKeyToIndex moves one key and clamps the target", () => {
    expect(moveKeyToIndex(["a", "b", "c"], "c", 0)).toEqual(["c", "a", "b"]);
    expect(moveKeyToIndex(["a", "b", "c"], "a", 99)).toEqual(["b", "c", "a"]);
    expect(moveKeyToIndex(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
  });

  test("reorderTypes moves among the visible types and leaves hidden ones in place", () => {
    const order = [...CATALOG_TYPES];
    // Only Project, Personal and Built-in are on screen; Built-in is dragged to the top.
    expect(reorderTypes(order, ["project", "personal", "built-in"], "built-in", 0)).toEqual([
      "built-in",
      "repository",
      "project",
      "admin",
      "plugin",
      "personal",
    ]);
  });

  test("dropIndex counts the sibling thresholds the pointer has passed", () => {
    expect(dropIndex([10, 50, 90], 5)).toBe(0);
    expect(dropIndex([10, 50, 90], 60)).toBe(2);
    expect(dropIndex([10, 50, 90], 120)).toBe(3);
  });

  test("siblingDropThresholds uses midpoints for short sections and near-edge caps for tall ones", () => {
    const boxes = [
      { top: 0, height: 34 }, // collapsed (center 17)
      { top: 40, height: 180 }, // expanded
      { top: 226, height: 1200 }, // very tall expanded
    ];
    // Dragging index 1 up past collapsed index 0 uses 17; down past tall index 2 caps at 226 + 48 = 274.
    expect(siblingDropThresholds(boxes, 1)).toEqual([17, 274]);
    // Dragging index 2 up into expanded index 1 caps at (40 + 180) - 48 = 172.
    expect(siblingDropThresholds(boxes, 2)).toEqual([17, 172]);
  });
});
