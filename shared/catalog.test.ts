import { describe, expect, test } from "vitest";

import {
  activeType,
  catalogEntries,
  countByType,
  filterEntries,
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

  test("orders rows by type, then by name", () => {
    expect(catalogEntries(everything, "skills").map((entry) => entry.name)).toEqual([
      "batch",
      "review",
      "deploy",
      "lint",
      "notes",
      "audit",
      "zeta",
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

describe("countByType", () => {
  test("lists only the types present, in the fixed order, summing to the total", () => {
    const entries = catalogEntries(
      result({
        skills: [discovered("zeta", "plugin"), discovered("a", "repo"), discovered("b", "repo")],
        reportedSkills: [reported("review")],
      }),
      "skills",
    );
    const counts = countByType(entries);
    expect(counts.types).toEqual([
      { type: "built-in", count: 1 },
      { type: "repository", count: 2 },
      { type: "plugin", count: 1 },
    ]);
    expect(counts.total).toBe(4);
    expect(counts.types.reduce((sum, { count }) => sum + count, 0)).toBe(counts.total);
  });

  test("offers no type for an empty list", () => {
    expect(countByType(catalogEntries(result({}), "commands"))).toEqual({ total: 0, types: [] });
  });
});

describe("filterEntries", () => {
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
  const names = (filter: Parameters<typeof filterEntries>[1]) =>
    filterEntries(entries, filter).map((entry) => entry.name);

  test("returns everything with no type and no search", () => {
    expect(names({ type: null, search: "  " })).toEqual(["batch", "review", "deploy", "notes"]);
  });

  test("narrows to one type", () => {
    expect(names({ type: "built-in", search: "" })).toEqual(["batch", "review"]);
  });

  test("searches names and descriptions, ignoring case", () => {
    expect(names({ type: null, search: "REVIEW" })).toEqual(["review", "notes"]);
  });

  test("applies the type and the search together", () => {
    expect(names({ type: "personal", search: "review" })).toEqual(["notes"]);
    expect(names({ type: "project", search: "review" })).toEqual([]);
  });
});

describe("activeType", () => {
  const counts = countByType(
    catalogEntries(result({ skills: [discovered("deploy", "project")] }), "skills"),
  );

  test("keeps a selected type that is still listed", () => {
    expect(activeType(counts, "project")).toBe("project");
  });

  test("falls back to every type once the selected one is gone", () => {
    expect(activeType(counts, "plugin")).toBeNull();
    expect(activeType(counts, null)).toBeNull();
  });
});
