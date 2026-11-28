import path from "node:path";

import { dirsUpToRepoRoot } from "./repo-root";
import { readSkillCandidates, type SkillDirectoryCandidate } from "./skill-directory";
import type { SkillEntry } from "./skill-entry";

export interface AntigravityResolveOptions {
  cwd: string;
  /** `~/.gemini`, whose `config/skills` holds user-scoped Antigravity skills. */
  geminiHome: string;
  /** `~/.agents`, the shared cross-agent home for user-scoped skills. */
  agentsHome: string;
}

/**
 * Antigravity discovers workspace skills in `.agents/skills` (and `_agents/skills`)
 * from cwd up to the repository root, followed by user-scoped skills in
 * `~/.gemini/config/skills` and `~/.agents/skills`.
 */
export async function resolveAntigravitySkills(
  options: AntigravityResolveOptions,
): Promise<SkillEntry[]> {
  const dirs = await dirsUpToRepoRoot(options.cwd);

  const candidates: SkillDirectoryCandidate[] = dirs.flatMap((dir, index) => {
    const scope =
      index === 0
        ? { kind: "project" as const, label: "Project" }
        : { kind: "repo" as const, label: "Repository" };
    return [
      { dir: path.join(dir, ".agents", "skills"), ...scope },
      { dir: path.join(dir, "_agents", "skills"), ...scope },
    ];
  });

  candidates.push(
    { dir: path.join(options.geminiHome, "config", "skills"), kind: "personal", label: "Personal" },
    { dir: path.join(options.agentsHome, "skills"), kind: "personal", label: "Personal" },
  );

  return readSkillCandidates(candidates);
}
