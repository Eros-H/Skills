import type { PluginButtonContentProps, PluginHostProps } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/react-native";
import { useCallback, useMemo } from "react";
import { Pressable, Text, View } from "react-native";

import { CatalogBrowser } from "./browser";
import type { Catalog } from "./catalogs";

/** Which agent's tab the popover's open button leads to: the pill's own. */
export type TabTarget = { workspaceId: string; agentId: string };

// The host pads the popover itself, so this is only the spacing between rows.
const PADDING = 12;

/**
 * A composer pill's popover: its catalog's own browser, drawn inside the surface
 * Paseo anchors to the pill, under a header whose button opens that catalog's
 * tab.
 *
 * Content props carry no `openPanel` — only the client context has it — so the
 * pill hands in the one call the header needs. Built once per catalog per client
 * entry, not per pill: the target arrives in the props.
 */
export function createCatalogPopover(catalog: Catalog, openTab: (target: TabTarget) => void) {
  return function CatalogPopover(props: PluginButtonContentProps) {
    // The union also covers header buttons; a composer pill is always an agent's.
    if (props.context !== "agent") return null;
    return (
      <CatalogPopoverBody
        catalog={catalog}
        theme={props.theme}
        compact={props.layout.compact}
        target={{ workspaceId: props.workspaceId, agentId: props.agentId }}
        close={props.close}
        openTab={openTab}
      />
    );
  };
}

function CatalogPopoverBody({
  catalog,
  theme,
  compact,
  target,
  close,
  openTab,
}: {
  catalog: Catalog;
  theme: PluginHostProps["theme"];
  compact: boolean;
  target: TabTarget;
  close: () => void;
  openTab: (target: TabTarget) => void;
}) {
  const { workspaceId, agentId } = target;
  const styles = useMemo(
    () => ({
      header: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
        justifyContent: "space-between" as const,
        marginBottom: PADDING,
      },
      title: { color: theme.colors.foreground, fontSize: 15 },
      open: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
        gap: 4,
        marginLeft: "auto" as const,
      },
      openLabel: { color: theme.colors.accent, fontSize: 13 },
    }),
    [theme],
  );

  const handleOpenTab = useCallback(() => {
    openTab({ workspaceId, agentId });
    close();
  }, [openTab, close, workspaceId, agentId]);

  return (
    <View>
      <View style={styles.header}>
        {/* A compact layout presents this as a sheet the host already titles. */}
        {compact ? null : <Text style={styles.title}>{catalog.title}</Text>}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open the ${catalog.title} tab`}
          hitSlop={8}
          style={styles.open}
          onPress={handleOpenTab}
        >
          <Text style={styles.openLabel}>Open tab</Text>
          <Icon name="Maximize2" size={13} color={theme.colors.accent} />
        </Pressable>
      </View>
      {/* The composer under this popover is already the agent's, so a successful
          invoke only has to get out of the way of the turn it started. */}
      <CatalogBrowser
        theme={theme}
        frame="popover"
        padding={PADDING}
        agentId={agentId}
        catalog={catalog}
        onInvoked={close}
      />
    </View>
  );
}
