import type { PluginAgentPanelProps } from "@getpaseo/plugin/client";
import { useCallback } from "react";

import { CatalogBrowser } from "./browser";
import type { Catalog } from "./catalogs";

/** One catalog's workspace tab: the browser, framed as a whole screen. */
export function createCatalogPanel(catalog: Catalog) {
  return function CatalogPanel({ theme, layout, agentId, navigation }: PluginAgentPanelProps) {
    /**
     * Invoking sent a message to the user's live agent, so the agent's own tab is
     * where the result appears — leaving the user on this tab hides the thing
     * they just asked for. `openAgent` runs the app's own `navigateToAgent`
     * against this host.
     *
     * `navigation` is typed optional because hosts before 0.7.0-beta.3 passed
     * nothing; this plugin requires a far newer Paseo and each app checks that
     * against its own version before evaluating this bundle, so every client
     * that can run this code passes it. The `undefined` branch is the old
     * behaviour — back to the list, still on this tab — rather than a broken one.
     */
    const handleInvoked = useCallback(
      function handleInvoked() {
        navigation?.openAgent({ agentId });
      },
      [agentId, navigation],
    );

    return (
      <CatalogBrowser
        theme={theme}
        frame="screen"
        padding={layout.compact ? 12 : 20}
        agentId={agentId}
        catalog={catalog}
        onInvoked={handleInvoked}
      />
    );
  };
}
