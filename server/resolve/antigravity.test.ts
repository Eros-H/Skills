import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, test } from "vitest";

import { resolveAntigravitySkills } from "./antigravity";

let root: string;

async function writeSkill(dir: string, name: string, description: string): Promise<void> {
  const skillDir = path.join(dir, name);
  await mkdir(skillDir, { recursive: true });
  await writeFile(
    path.join(skillDir, "SKILL.md"),
    `---\nname: ${name}\ndescription: ${description}\n---\n\nBody for ${name}.\n`,
    "utf8",
  );
}

/** Every root outside cwd points into the temp dir, so nothing reads the real home. */
function resolve(cwd: string) {
  return resolveAntigravitySkills({
    cwd,
    geminiHome: path.join(root, "gemini-home"),
    agentsHome: path.join(root, "agents-home"),
  });
}

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "paseo-skills-antigravity-"));
});

describe("resolveAntigravitySkills", () => {
  test("finds a skill in the working directory's .agents/skills", async () => {
    const cwd = path.join(root, "work");
    await writeSkill(path.join(cwd, ".agents", "skills"), "deploy", "Deploys the app");

    const skills = await resolve(cwd);

    expect(skills).toHaveLength(1);
    expect(skills[0]?.name).toBe("deploy");
    expect(skills[0]?.description).toBe("Deploys the app");
    expect(skills[0]?.source.kind).toBe("project");
    expect(skills[0]?.source.label).toBe("Project");
    expect(skills[0]?.path).toBe(path.join(cwd, ".agents", "skills", "deploy", "SKILL.md"));
    expect(skills[0]?.status).toBe("discovered");
  });

  test("finds a skill in _agents/skills", async () => {
    const cwd = path.join(root, "work");
    await writeSkill(path.join(cwd, "_agents", "skills"), "deploy", "Deploys the app");

    const skills = await resolve(cwd);

    expect(skills.map((skill) => skill.name)).toEqual(["deploy"]);
    expect(skills[0]?.source.kind).toBe("project");
  });

  test(".agents wins a name collision with _agents in the same directory", async () => {
    const cwd = path.join(root, "work");
    await writeSkill(path.join(cwd, ".agents", "skills"), "deploy", "Dot version");
    await writeSkill(path.join(cwd, "_agents", "skills"), "deploy", "Underscore version");

    const skills = await resolve(cwd);

    expect(skills).toHaveLength(1);
    expect(skills[0]?.description).toBe("Dot version");
  });

  test("reads every directory from the working directory up to the repository root", async () => {
    const repo = path.join(root, "repo");
    const cwd = path.join(repo, "packages", "app");
    await mkdir(path.join(repo, ".git"), { recursive: true });
    await mkdir(cwd, { recursive: true });
    await writeSkill(path.join(repo, ".agents", "skills"), "release", "Cuts a release");
    await writeSkill(path.join(repo, "packages", "_agents", "skills"), "bump", "Bumps versions");

    const skills = await resolve(cwd);

    expect(skills.map((skill) => skill.name)).toEqual(["bump", "release"]);
    expect(skills.every((skill) => skill.source.kind === "repo")).toBe(true);
    expect(skills.every((skill) => skill.source.label === "Repository")).toBe(true);
  });

  test("a nearer ancestor wins a name collision with the repository root", async () => {
    const repo = path.join(root, "repo");
    const cwd = path.join(repo, "packages", "app");
    await mkdir(path.join(repo, ".git"), { recursive: true });
    await mkdir(cwd, { recursive: true });
    await writeSkill(path.join(repo, ".agents", "skills"), "release", "Root version");
    await writeSkill(path.join(repo, "packages", ".agents", "skills"), "release", "Nearer version");

    const skills = await resolve(cwd);

    expect(skills).toHaveLength(1);
    expect(skills[0]?.description).toBe("Nearer version");
  });

  test("does not climb above the working directory outside a repository", async () => {
    const cwd = path.join(root, "loose", "work");
    await mkdir(cwd, { recursive: true });
    await writeSkill(path.join(root, "loose", ".agents", "skills"), "stray", "Not in a repo");

    const skills = await resolve(cwd);

    expect(skills).toEqual([]);
  });

  test("finds personal skills in ~/.gemini/config/skills and ~/.agents/skills", async () => {
    const cwd = path.join(root, "work");
    await mkdir(cwd, { recursive: true });
    await writeSkill(path.join(root, "gemini-home", "config", "skills"), "gemini-only", "From gemini");
    await writeSkill(path.join(root, "agents-home", "skills"), "shared", "From agents");

    const skills = await resolve(cwd);

    expect(skills.map((skill) => skill.name)).toEqual(["gemini-only", "shared"]);
    expect(skills.every((skill) => skill.source.kind === "personal")).toBe(true);
    expect(skills.every((skill) => skill.source.label === "Personal")).toBe(true);
  });

  test("~/.gemini/config/skills wins a name collision with ~/.agents/skills", async () => {
    const cwd = path.join(root, "work");
    await mkdir(cwd, { recursive: true });
    await writeSkill(path.join(root, "gemini-home", "config", "skills"), "review", "Gemini version");
    await writeSkill(path.join(root, "agents-home", "skills"), "review", "Agents version");

    const skills = await resolve(cwd);

    expect(skills).toHaveLength(1);
    expect(skills[0]?.description).toBe("Gemini version");
  });

  test("the working directory wins a name collision with personal homes", async () => {
    const cwd = path.join(root, "work");
    await writeSkill(path.join(cwd, ".agents", "skills"), "deploy", "Local version");
    await writeSkill(path.join(root, "gemini-home", "config", "skills"), "deploy", "Gemini version");
    await writeSkill(path.join(root, "agents-home", "skills"), "deploy", "Agents version");

    const skills = await resolve(cwd);

    expect(skills).toHaveLength(1);
    expect(skills[0]?.description).toBe("Local version");
    expect(skills[0]?.source.kind).toBe("project");
  });

  test("skips entries missing required frontmatter and returns empty when absent", async () => {
    const cwd = path.join(root, "work");
    const skillDir = path.join(cwd, ".agents", "skills", "broken");
    await mkdir(skillDir, { recursive: true });
    await writeFile(path.join(skillDir, "SKILL.md"), "---\nname: broken\n---\nbody\n", "utf8");

    expect(await resolve(cwd)).toEqual([]);
    expect(await resolve(path.join(root, "missing"))).toEqual([]);
  });

  test("sorts alphabetically across scopes and preserves user-invocable flag", async () => {
    const cwd = path.join(root, "work");
    await writeSkill(path.join(cwd, ".agents", "skills"), "zeta", "Last");
    await writeSkill(path.join(root, "gemini-home", "config", "skills"), "alpha", "First");
    const internalDir = path.join(cwd, ".agents", "skills", "middle");
    await mkdir(internalDir, { recursive: true });
    await writeFile(
      path.join(internalDir, "SKILL.md"),
      "---\nname: middle\ndescription: Internal\nuser-invocable: false\n---\nbody\n",
      "utf8",
    );

    const skills = await resolve(cwd);

    expect(skills.map((skill) => skill.name)).toEqual(["alpha", "middle", "zeta"]);
    expect(skills[1]?.userInvocable).toBe(false);
    expect(skills[2]?.userInvocable).toBe(true);
  });
});
