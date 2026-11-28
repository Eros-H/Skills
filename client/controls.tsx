import type { PluginHostProps } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/react-native";
import { useMemo, useState } from "react";
import { Platform, Pressable, Text, TextInput, View, type TextInputProps } from "react-native";

type Theme = PluginHostProps["theme"];

// The browser draws its own focus border; the web's default outline would
// double it.
const NO_OUTLINE = Platform.OS === "web" ? { outlineStyle: "none" as never } : null;

/**
 * A quiet bordered button — an icon and a short label on the raised surface —
 * for the browser's secondary actions: back, Open tab, Copy path. It brightens
 * on hover the way Paseo's own toolbar buttons do.
 */
export function QuietButton({
  theme,
  icon,
  label,
  accessibilityLabel,
  onPress,
}: {
  theme: Theme;
  icon: string;
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
}) {
  const [hovered, setHovered] = useState(false);
  const { colors } = theme;
  const tint = hovered ? colors.foreground : colors.foregroundMuted;
  const styles = useMemo(
    () => ({
      button: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
        alignSelf: "flex-start" as const,
        gap: 6,
        height: 28,
        paddingHorizontal: 10,
        borderRadius: 6,
        borderWidth: 1,
        borderColor: colors.border,
      },
      label: { fontSize: 13, fontWeight: "500" as const },
    }),
    [colors],
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      hitSlop={4}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: hovered || pressed ? colors.surface2 : colors.surface1 },
      ]}
    >
      <Icon name={icon} size={14} color={tint} />
      <Text style={[styles.label, { color: tint }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/** The one filled button on a screen: the action the screen exists for. */
export function PrimaryButton({
  theme,
  icon,
  label,
  disabled,
  onPress,
}: {
  theme: Theme;
  icon: string;
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const [hovered, setHovered] = useState(false);
  const { colors } = theme;
  const styles = useMemo(
    () => ({
      button: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
        justifyContent: "center" as const,
        gap: 6,
        height: 34,
        paddingHorizontal: 14,
        borderRadius: 6,
        backgroundColor: colors.accent,
      },
      label: { color: colors.accentForeground, fontSize: 13, fontWeight: "600" as const },
    }),
    [colors],
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { opacity: disabled ? 0.6 : pressed ? 0.8 : hovered ? 0.9 : 1 },
      ]}
    >
      <Icon name={icon} size={14} color={colors.accentForeground} />
      <Text style={styles.label} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * A text field on the raised surface with a hairline border that firms up on
 * focus, optionally led by an icon. It fills its row, so it can sit beside a
 * button.
 */
export function Field({
  theme,
  icon,
  onFocus,
  onBlur,
  ...input
}: Omit<TextInputProps, "style" | "placeholderTextColor"> & { theme: Theme; icon?: string }) {
  const [focused, setFocused] = useState(false);
  const { colors } = theme;
  const styles = useMemo(
    () => ({
      box: {
        flex: 1,
        // A web input has an intrinsic width that would otherwise push siblings out.
        minWidth: 0,
        flexDirection: "row" as const,
        alignItems: "center" as const,
        gap: 8,
        height: 34,
        paddingHorizontal: 10,
        borderRadius: 6,
        borderWidth: 1,
        backgroundColor: colors.surface1,
      },
      input: {
        flex: 1,
        minWidth: 0,
        height: "100%" as const,
        color: colors.foreground,
        fontSize: 14,
        padding: 0,
        ...NO_OUTLINE,
      },
    }),
    [colors],
  );
  return (
    <View style={[styles.box, { borderColor: focused ? colors.foregroundMuted : colors.border }]}>
      {icon ? <Icon name={icon} size={14} color={colors.foregroundMuted} /> : null}
      <TextInput
        {...input}
        style={styles.input}
        placeholderTextColor={colors.foregroundMuted}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
      />
    </View>
  );
}
