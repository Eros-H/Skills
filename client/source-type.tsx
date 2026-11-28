import type { PluginHostProps } from "@getpaseo/plugin/client";
import { useMemo } from "react";
import { Text, View } from "react-native";

import type { CatalogType } from "../shared/catalog";

type Theme = PluginHostProps["theme"];
type Colors = Theme["colors"];

export const TYPE_LABELS: Record<CatalogType, string> = {
  project: "Project",
  repository: "Repository",
  personal: "Personal",
  admin: "Admin",
  plugin: "Plugin",
  "built-in": "Built-in",
};

function parseHex(color: string): [number, number, number] | null {
  const match = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!match) return null;
  const hex = match[1];
  return [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16)) as [number, number, number];
}

function isDark(colors: Colors): boolean {
  const rgb = parseHex(colors.surface0);
  if (!rgb) return true;
  return 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2] < 128;
}

function withAlpha(color: string, alpha: number): string | null {
  const rgb = parseHex(color);
  return rgb ? `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})` : null;
}

/**
 * The hue each type is drawn in. Four come straight from the theme. Paseo has a
 * blue and a purple of its own — its running dot and its merged state — that
 * the plugin theme does not expose, so those two are mirrored here, in the
 * dark and light variants Paseo itself picks by surface lightness.
 *
 * Plugin stays neutral: six hues side by side read as noise, and the plugin a
 * skill came from matters less than whether it is the project's own.
 */
function typeHue(colors: Colors, type: CatalogType): string | null {
  switch (type) {
    case "project":
      return colors.statusSuccess;
    case "repository":
      return isDark(colors) ? "#a890d5" : "#7347af";
    case "personal":
      return colors.statusWarning;
    case "admin":
      return colors.statusDanger;
    case "plugin":
      return null;
    case "built-in":
      return isDark(colors) ? "#5caaf6" : "#268ae0";
  }
}

/**
 * Text, fill and outline for a type: the hue itself for the text over a faint
 * wash of it, so the pill stays legible on every surface. A theme colour that
 * is not a plain hex cannot be washed, and falls back to the neutral pill.
 */
export function typeTone(colors: Colors, type: CatalogType) {
  const neutral = {
    text: colors.foregroundMuted,
    fill: withAlpha(colors.foregroundMuted, 0.12) ?? colors.surface2,
    outline: withAlpha(colors.foregroundMuted, 0.35) ?? colors.border,
  };
  const hue = typeHue(colors, type);
  if (hue === null) return neutral;
  const fill = withAlpha(hue, 0.14);
  const outline = withAlpha(hue, 0.4);
  return fill && outline ? { text: hue, fill, outline } : neutral;
}

/**
 * A type's pill: the title of its section in the list. `height` is the line
 * height of the row it sits in, so it centres on that line.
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
  const styles = useMemo(() => {
    const tone = typeTone(theme.colors, type);
    return {
      pill: {
        height,
        borderRadius: height / 2,
        paddingHorizontal: 8,
        justifyContent: "center" as const,
        flexShrink: 0,
        backgroundColor: tone.fill,
        borderWidth: 1,
        borderColor: tone.outline,
      },
      label: { color: tone.text, fontSize: 11, fontWeight: "500" as const },
    };
  }, [theme, type, height]);
  return (
    <View style={styles.pill}>
      <Text style={styles.label} numberOfLines={1}>
        {TYPE_LABELS[type]}
      </Text>
    </View>
  );
}
