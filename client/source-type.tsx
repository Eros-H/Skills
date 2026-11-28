import type { PluginHostProps } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/react-native";
import { useMemo } from "react";
import { Pressable, Text, View } from "react-native";

import type { CatalogType, TypeCounts } from "../shared/catalog";

type Theme = PluginHostProps["theme"];

const TYPE_LABELS: Record<CatalogType, string> = {
  "built-in": "Built-in",
  project: "Project",
  repository: "Repository",
  personal: "Personal",
  admin: "Admin",
  plugin: "Plugin",
};

/**
 * The type a row carries, drawn beside its name. `height` is the name's line
 * height, so the pill sits exactly on the title line whatever that line is.
 */
export function TypePill({
  theme,
  type,
  height,
}: {
  theme: Theme;
  type: CatalogType;
  height: number;
}) {
  const styles = useMemo(
    () => ({
      pill: {
        height,
        borderRadius: height / 2,
        paddingHorizontal: 8,
        justifyContent: "center" as const,
        flexShrink: 0,
        backgroundColor: theme.colors.surface2,
        borderWidth: 1,
        borderColor: theme.colors.border,
      },
      label: { color: theme.colors.foregroundMuted, fontSize: 11 },
    }),
    [theme, height],
  );
  return (
    <View style={styles.pill}>
      <Text style={styles.label} numberOfLines={1}>
        {TYPE_LABELS[type]}
      </Text>
    </View>
  );
}

/**
 * Opens the type filter. The glyph is the one Paseo's own composer uses for its
 * options button, so it reads as the same kind of control; it is tinted while a
 * type is filtering the list, which is the only sign a closed menu gives.
 */
export function TypeFilterButton({
  theme,
  active,
  open,
  onPress,
}: {
  theme: Theme;
  active: boolean;
  open: boolean;
  onPress: () => void;
}) {
  const tint = active ? theme.colors.accent : theme.colors.foregroundMuted;
  const style = useMemo(
    () => ({
      alignSelf: "stretch" as const,
      width: 38,
      alignItems: "center" as const,
      justifyContent: "center" as const,
      borderWidth: 1,
      borderColor: tint,
      borderRadius: 8,
    }),
    [tint],
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Filter by type"
      accessibilityState={{ expanded: open }}
      style={style}
      onPress={onPress}
    >
      <Icon name="Settings2" size={16} color={tint} />
    </Pressable>
  );
}

/**
 * The filter's options: everything, then each type the list actually holds.
 *
 * Drawn in the flow under the search row, not floated over the list. The pill's
 * popover is a short host surface that clips what leaves it, so a floating menu
 * over a list of two rows would lose its lower options.
 */
export function TypeFilterMenu({
  theme,
  counts,
  selected,
  onSelect,
}: {
  theme: Theme;
  counts: TypeCounts;
  selected: CatalogType | null;
  onSelect: (type: CatalogType | null) => void;
}) {
  const styles = useMemo(
    () => ({
      menu: {
        borderWidth: 1,
        borderColor: theme.colors.border,
        borderRadius: 8,
        paddingVertical: 4,
        marginBottom: 8,
      },
      option: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
        justifyContent: "space-between" as const,
        paddingHorizontal: 12,
        paddingVertical: 7,
      },
      label: { color: theme.colors.foreground, fontSize: 14 },
    }),
    [theme],
  );
  const options: Array<{ type: CatalogType | null; label: string }> = [
    { type: null, label: `All (${counts.total})` },
    ...counts.types.map(({ type, count }) => ({ type, label: `${TYPE_LABELS[type]} (${count})` })),
  ];
  return (
    <View accessibilityRole="menu" style={styles.menu}>
      {options.map((option) => (
        <Pressable
          key={option.type ?? "all"}
          accessibilityRole="menuitem"
          accessibilityState={{ selected: option.type === selected }}
          style={styles.option}
          onPress={() => onSelect(option.type)}
        >
          <Text style={styles.label}>{option.label}</Text>
          {option.type === selected ? (
            <Icon name="Check" size={14} color={theme.colors.accent} />
          ) : null}
        </Pressable>
      ))}
    </View>
  );
}
