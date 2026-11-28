import { useAgent, useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";

import { listSkills } from "../shared/skills";

/**
 * Skills and Commands are two readings of one `skills.list` answer, and each has
 * a tab, a popover and a composer pill asking for it. They all share this query
 * key and answer each other's cache: both pills counting, or a tab opened from a
 * pill that has already counted, cost one scan between them. `cwd` is in the key
 * because a rebased or moved workspace changes what discovery finds.
 */
export function useSkillsQuery(agentId: string) {
  const cwd = useAgent(agentId, (snapshot) => snapshot.cwd);
  const callListSkills = useRpc(listSkills);
  return useQuery({
    queryKey: ["skills", agentId, cwd],
    queryFn: () => callListSkills({ agentId }),
    enabled: cwd != null,
    retry: false,
  });
}
