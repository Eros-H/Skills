import { type PluginHostProps, useAgent, usePaseo, useRpc } from "@getpaseo/plugin/client";
import { copyText, Icon, useToast } from "@getpaseo/plugin/client/react-native";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, Text, View } from "react-native";

import { useBrowserPrefs } from "./browser-prefs";
import type { Catalog } from "./catalogs";
import { Field, PrimaryButton, QuietButton } from "./controls";
import { type SectionSortable, useSectionSortable } from "./drag-reorder";
import { invocationText, sendInvocation } from "./invoke";
import { useSkillsQuery } from "./skills-query";
import { TYPE_LABELS, TypePill } from "./source-type";
import {
  catalogEntries,
  groupByType,
  reorderTypes,
  searchEntries,
  type CatalogEntry,
  type CatalogType,
  type TypeSection,
} from "../shared/catalog";
import { readSkill } from "../shared/skills";

type Theme = PluginHostProps["theme"];

// Menlo does not exist on Android, where an unknown family silently falls back
// to the default proportional font.
const MONO = Platform.select({ ios: "Menlo", default: "monospace" });

// A row's name line and a section header's pill share this height.
const TITLE_LINE_HEIGHT = 20;

// The space between type sections, which a neighbour also slides across while
// one is dragged.
const SECTION_GAP = 6;

/**
 * Where the browser is drawn. The panel is a whole tab, so it scrolls and
 * paints its own background. A composer pill's popover is a host surface that
 * already scrolls, pads and paints, so the browser draws only its content there:
 * a second scroll view inside the host's would fight it for the gesture.
 */
export type BrowserFrame = "screen" | "popover";

/**
 * How many lines a detail screen's long texts get in each frame; `undefined` is
 * all of them.
 *
 * The popover's pages share the host's one scroll view, and nothing in the
 * plugin API can move its offset — so a detail opened from far down a long list
 * would keep that offset and open with its back link, arguments and Invoke out
 * of view. Capping the detail keeps it within the popover's height, which leaves
 * the host no room to scroll: the offset falls back to the top, and the list
 * returned to from there starts at the top too. The tab shows it all.
 */
function detailLines(frame: BrowserFrame) {
  return frame === "popover"
    ? { description: 4, body: 6 }
    : { description: undefined, body: undefined };
}

function Frame({
  frame,
  theme,
  padding,
  children,
}: {
  frame: BrowserFrame;
  theme: Theme;
  padding: number;
  children: ReactNode;
}) {
  const styles = useMemo(
    () => ({
      screen: { flex: 1, backgroundColor: theme.colors.surface0 },
      content: { padding },
    }),
    [theme, padding],
  );
  if (frame === "popover") return <View>{children}</View>;
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {children}
    </ScrollView>
  );
}

function detailStyles(theme: Theme, padding: number) {
  return {
    back: { marginBottom: padding },
    name: {
      color: theme.colors.foreground,
      fontSize: 18,
      fontWeight: "600" as const,
      marginBottom: 4,
    },
    description: { color: theme.colors.foregroundMuted, marginBottom: padding },
    path: { color: theme.colors.foregroundMuted, fontSize: 12, fontFamily: MONO },
    copy: { marginTop: 8, marginBottom: padding },
    invokeRow: {
      flexDirection: "row" as const,
      alignItems: "center" as const,
      gap: 8,
      marginBottom: padding,
    },
    body: { color: theme.colors.foreground, fontFamily: MONO, fontSize: 12 },
    error: { color: theme.colors.statusDanger, marginBottom: padding },
    invokeError: { color: theme.colors.statusDanger, marginTop: -4, marginBottom: padding },
    notInvocable: { color: theme.colors.foregroundMuted, marginBottom: padding },
  };
}

type DetailStyles = ReturnType<typeof detailStyles>;

/**
 * Owns the arguments field and the send. The re-entrancy guard lives here rather
 * than in each detail screen: a double tap on a slow connection would otherwise
 * invoke the skill twice on the user's live agent.
 *
 * `onInvoked` is deliberately not `onBack`. Both used to be the same callback,
 * which meant a successful invoke left the user on the Skills tab watching the
 * list — the turn it had just started was one tab away, with nothing saying so.
 */
function useInvoke(agentId: string, onInvoked: () => void) {
  const paseo = usePaseo();
  const toast = useToast();
  const [args, setArgs] = useState("");
  const [invokeError, setInvokeError] = useState<string | null>(null);
  const [isInvoking, setIsInvoking] = useState(false);

  // Whether this detail screen is still the one on show; a send outlives it when
  // the user goes back or the popover closes. See `sendInvocation`.
  const showing = useRef(false);
  useEffect(() => {
    showing.current = true;
    return () => {
      showing.current = false;
    };
  }, []);

  async function invoke(name: string) {
    if (isInvoking) return;
    setIsInvoking(true);
    setInvokeError(null);
    await sendInvocation({
      send: (text) => paseo.agents.ref(agentId).send(text),
      text: invocationText(name, args),
      isShowing: () => showing.current,
      onSent: onInvoked,
      onFailure(message) {
        setInvokeError(message);
        setIsInvoking(false);
      },
      onUnseenFailure(message) {
        toast.error(`Could not invoke /${name}: ${message}`);
      },
    });
  }

  return { args, setArgs, invoke, invokeError, isInvoking };
}

/**
 * The arguments field and Invoke button on one line, and the error under them,
 * shared by both detail screens. Return in the field invokes too.
 */
function InvokeControls({
  styles,
  theme,
  name,
  controls,
}: {
  styles: DetailStyles;
  theme: Theme;
  name: string;
  controls: ReturnType<typeof useInvoke>;
}) {
  return (
    <>
      <View style={styles.invokeRow}>
        <Field
          theme={theme}
          value={controls.args}
          onChangeText={controls.setArgs}
          onSubmitEditing={() => void controls.invoke(name)}
          placeholder="Arguments (optional)"
          autoCorrect={false}
          autoCapitalize="none"
        />
        <PrimaryButton
          theme={theme}
          icon="Play"
          label={controls.isInvoking ? "Sending…" : "Invoke"}
          disabled={controls.isInvoking}
          onPress={() => void controls.invoke(name)}
        />
      </View>
      {controls.invokeError ? <Text style={styles.invokeError}>{controls.invokeError}</Text> : null}
    </>
  );
}

/** The detail screens' way back to the list they were opened from. */
function BackButton({
  theme,
  styles,
  label,
  onBack,
}: {
  theme: Theme;
  styles: DetailStyles;
  label: string;
  onBack: () => void;
}) {
  return (
    <View style={styles.back}>
      <QuietButton theme={theme} icon="ChevronLeft" label={label} onPress={onBack} />
    </View>
  );
}

function SkillDetail({
  theme,
  frame,
  padding,
  agentId,
  skillId,
  userInvocable,
  backLabel,
  onBack,
  onInvoked,
}: {
  theme: Theme;
  frame: BrowserFrame;
  padding: number;
  agentId: string;
  skillId: string;
  userInvocable: boolean;
  backLabel: string;
  onBack: () => void;
  onInvoked: () => void;
}) {
  const callReadSkill = useRpc(readSkill);
  const toast = useToast();
  const controls = useInvoke(agentId, onInvoked);

  const query = useQuery({
    queryKey: ["skill", agentId, skillId],
    queryFn: () => callReadSkill({ agentId, skillId }),
    retry: false,
  });

  const styles = useMemo(() => detailStyles(theme, padding), [theme, padding]);
  const lines = detailLines(frame);

  return (
    <Frame frame={frame} theme={theme} padding={padding}>
      <BackButton theme={theme} styles={styles} label={backLabel} onBack={onBack} />
      {query.isPending ? (
        <ActivityIndicator color={theme.colors.foregroundMuted} />
      ) : query.isError ? (
        <Text style={styles.error}>{(query.error as Error).message}</Text>
      ) : (
        <>
          <Text style={styles.name}>{query.data.name}</Text>
          <Text style={styles.description} numberOfLines={lines.description}>
            {query.data.description}
          </Text>
          {/* The popover is for running a skill, not locating it; the tab keeps the path. */}
          {frame === "screen" ? (
            <>
              <Text style={styles.path} selectable>
                {query.data.path}
              </Text>
              <View style={styles.copy}>
                <QuietButton
                  theme={theme}
                  icon="Copy"
                  label="Copy path"
                  onPress={() => {
                    // The path is `selectable` above, so a platform that denies
                    // programmatic copying still leaves long-press and OS Copy.
                    const path = query.data.path;
                    void copyText(path).then(
                      () => toast.show("Path copied", { variant: "success" }),
                      () => toast.error("Could not copy. Select the path and use Copy."),
                    );
                  }}
                />
              </View>
            </>
          ) : null}
          {userInvocable ? (
            <InvokeControls
              styles={styles}
              theme={theme}
              name={query.data.name}
              controls={controls}
            />
          ) : (
            <Text style={styles.notInvocable}>
              This skill is model-invoked only. The agent can use it, but it cannot be run as a
              command.
            </Text>
          )}
          <Text style={styles.body} numberOfLines={lines.body}>
            {query.data.body}
          </Text>
        </>
      )}
    </Frame>
  );
}

/**
 * Detail for an entry the session reported. There is no `SKILL.md` behind it, so
 * there is no path, no body, and no `skills.read` call — but the description
 * renders in full here rather than clipped to two lines, and the agent can still
 * be asked to run it.
 */
function ReportedDetail({
  theme,
  frame,
  padding,
  agentId,
  entry,
  argumentHint,
  note,
  backLabel,
  onBack,
  onInvoked,
}: {
  theme: Theme;
  frame: BrowserFrame;
  padding: number;
  agentId: string;
  entry: CatalogEntry;
  argumentHint: string;
  note: string | null;
  backLabel: string;
  onBack: () => void;
  onInvoked: () => void;
}) {
  const controls = useInvoke(agentId, onInvoked);
  const styles = useMemo(() => detailStyles(theme, padding), [theme, padding]);

  return (
    <Frame frame={frame} theme={theme} padding={padding}>
      <BackButton theme={theme} styles={styles} label={backLabel} onBack={onBack} />
      <Text style={styles.name}>{entry.name}</Text>
      {argumentHint ? <Text style={styles.path}>{argumentHint}</Text> : null}
      <Text
        style={[styles.description, { marginTop: 8 }]}
        numberOfLines={detailLines(frame).description}
        selectable
      >
        {entry.description}
      </Text>
      <InvokeControls styles={styles} theme={theme} name={entry.name} controls={controls} />
      {note ? <Text style={styles.notInvocable}>{note}</Text> : null}
    </Frame>
  );
}


// What a reported skill's detail says in place of the file it does not have.
// Commands never have one, so there the absence needs no explaining.
const REPORTED_SKILL_NOTE =
  "The agent reported this itself. It has no SKILL.md on disk, so there is nothing further to show.";

function listStyles(theme: Theme, padding: number) {
  const { colors } = theme;
  return {
    search: { flexDirection: "row" as const, marginBottom: 10 },
    sections: { gap: SECTION_GAP },
    section: { gap: 4 },
    header: {
      flexDirection: "row" as const,
      alignItems: "center" as const,
      gap: 8,
      minHeight: 34,
      paddingHorizontal: 8,
      paddingVertical: 6,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.border,
      userSelect: "none" as const,
    },
    dragging: {
      shadowColor: "#000000",
      shadowOpacity: 0.25,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 4 },
      elevation: 8,
    },
    count: {
      marginLeft: "auto" as const,
      color: colors.foregroundMuted,
      fontSize: 12,
      fontVariant: ["tabular-nums" as const],
    },
    body: {
      marginLeft: 12,
      paddingLeft: 6,
      borderLeftWidth: 1,
      borderLeftColor: colors.border,
      paddingBottom: 4,
    },
    row: { paddingVertical: 8, paddingHorizontal: 8, borderRadius: 6 },
    name: {
      color: colors.foreground,
      fontSize: 14,
      lineHeight: TITLE_LINE_HEIGHT,
    },
    // Nested in the name, so one ellipsis ends the line and the name is the
    // last thing it reaches. Its own line height stays under the name's: a
    // second font on the same baseline sits a little off-centre.
    hint: {
      color: colors.foregroundMuted,
      fontSize: 13,
      lineHeight: TITLE_LINE_HEIGHT - 4,
      fontFamily: MONO,
    },
    description: { color: colors.foregroundMuted, fontSize: 13, marginTop: 2 },
    note: { color: colors.foregroundMuted, fontSize: 12, marginBottom: 8 },
    message: { color: colors.foregroundMuted, marginTop: padding },
    error: { color: colors.statusDanger },
    reportedError: { color: colors.statusDanger, fontSize: 13, marginBottom: 8 },
  };
}

type ListStyles = ReturnType<typeof listStyles>;

function EntryRow({
  theme,
  styles,
  entry,
  onPress,
}: {
  theme: Theme;
  styles: ListStyles;
  entry: CatalogEntry;
  onPress: () => void;
}) {
  const [hovered, setHovered] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        hovered || pressed ? { backgroundColor: theme.colors.surface1 } : null,
      ]}
    >
      <Text style={styles.name} numberOfLines={1}>
        {entry.name}
        {entry.detail.kind === "reported" && entry.detail.argumentHint ? (
          <Text style={styles.hint}> {entry.detail.argumentHint}</Text>
        ) : null}
      </Text>
      <Text style={styles.description} numberOfLines={2}>
        {entry.description}
      </Text>
    </Pressable>
  );
}

/**
 * One type's section: a header to fold it and to drag it by, then its rows.
 *
 * The header is a raised, bordered bar with a chevron, titled with the type's
 * coloured pill and entry count. While a search is typed every section is open,
 * since a folded one would hide matches; the header then only drags.
 */
function TypeSectionView({
  theme,
  styles,
  section,
  index,
  collapsed,
  searching,
  sortable,
  onToggle,
  onSelect,
}: {
  theme: Theme;
  styles: ListStyles;
  section: TypeSection;
  index: number;
  collapsed: boolean;
  searching: boolean;
  sortable: SectionSortable;
  onToggle: () => void;
  onSelect: (key: string) => void;
}) {
  const [hovered, setHovered] = useState(false);
  const { colors } = theme;
  const dragging = sortable.activeDrag !== null;
  const draggingSelf = sortable.activeDrag?.id === section.type;
  const open = searching || !collapsed;
  // `onPointerDown` is a web prop react-native-web forwards to the DOM node.
  const pointerProps =
    Platform.OS === "web"
      ? { onPointerDown: (event: unknown) => sortable.start(section.type, event) }
      : null;

  return (
    <View
      ref={(node) => sortable.register(section.type, node)}
      style={[styles.section, sortable.styleFor(section.type, index)]}
    >
      <View
        {...pointerProps}
        onPointerEnter={() => {
          if (!dragging) setHovered(true);
        }}
        onPointerLeave={() => setHovered(false)}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${TYPE_LABELS[section.type]}, ${section.entries.length}`}
          accessibilityState={{ expanded: open }}
          disabled={searching}
          onPress={() => {
            if (sortable.justDropped()) return;
            onToggle();
          }}
          style={[
            styles.header,
            {
              backgroundColor:
                draggingSelf || (hovered && !dragging) ? colors.surface2 : colors.surface1,
            },
            draggingSelf ? styles.dragging : null,
          ]}
        >
          <Icon
            name={open ? "ChevronDown" : "ChevronRight"}
            size={14}
            color={hovered || draggingSelf ? colors.foreground : colors.foregroundMuted}
          />
          <TypePill theme={theme} type={section.type} height={TITLE_LINE_HEIGHT} />
          <Text style={styles.count}>{section.entries.length}</Text>
        </Pressable>
      </View>
      {open ? (
        <View style={styles.body}>
          {section.entries.map((entry) => (
            <EntryRow
              key={entry.key}
              theme={theme}
              styles={styles}
              entry={entry}
              onPress={() => onSelect(entry.key)}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

/**
 * The list, the search, the type sections, both detail screens and the invoke —
 * everything a tab shows, drawn by the tab and by the composer pill's popover
 * alike, and by Skills and Commands alike, so an entry run from any of the four
 * is sent the same way.
 *
 * `catalog` says which list this is and what it calls its entries. `onInvoked`
 * is what happens after a successful send, and it is the one thing the two
 * frames do differently: the tab moves to the agent's own tab, where the turn it
 * started is, while the popover closes over a composer that is already that
 * agent's.
 */
export function CatalogBrowser({
  theme,
  frame,
  padding,
  agentId,
  catalog,
  onInvoked,
}: {
  theme: Theme;
  frame: BrowserFrame;
  padding: number;
  agentId: string;
  catalog: Catalog;
  onInvoked: () => void;
}) {
  // Only a liveness check — the browser reads everything else off the query,
  // whose own hook is what tracks `cwd`.
  const agentCwd = useAgent(agentId, (snapshot) => snapshot.cwd);
  const [search, setSearch] = useState("");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const prefs = useBrowserPrefs(catalog.id);

  const query = useSkillsQuery(agentId);

  // The selection is cleared first, so the browser is back on its list when the
  // user returns to it rather than on the detail of an entry already run.
  const handleInvoked = useCallback(
    function handleInvoked() {
      setSelectedKey(null);
      onInvoked();
    },
    [onInvoked],
  );

  const styles = useMemo(() => listStyles(theme, padding), [theme, padding]);

  const entries = useMemo(
    () => (query.data ? catalogEntries(query.data, catalog.id) : []),
    [query.data, catalog.id],
  );
  const sections = useMemo(
    () => groupByType(searchEntries(entries, search), prefs.typeOrder),
    [entries, search, prefs.typeOrder],
  );
  const visibleTypes = useMemo(() => sections.map((section) => section.type), [sections]);
  const { typeOrder, setTypeOrder } = prefs;
  const handleReorder = useCallback(
    (moved: string, targetIndex: number) =>
      setTypeOrder(reorderTypes(typeOrder, visibleTypes, moved as CatalogType, targetIndex)),
    [typeOrder, visibleTypes, setTypeOrder],
  );
  const sortable = useSectionSortable({
    ids: visibleTypes,
    gap: SECTION_GAP,
    onReorder: handleReorder,
  });

  if (selectedKey !== null) {
    const entry = entries.find((candidate) => candidate.key === selectedKey);
    // A refetch can drop an entry that is gone from disk or that the session no
    // longer reports. Fall back to the list rather than rendering a detail
    // screen for something that is gone.
    if (!entry) {
      setSelectedKey(null);
      return null;
    }
    if (entry.detail.kind === "file") {
      return (
        <SkillDetail
          theme={theme}
          frame={frame}
          padding={padding}
          agentId={agentId}
          skillId={entry.detail.skillId}
          userInvocable={entry.detail.userInvocable}
          backLabel={catalog.backLabel}
          onBack={() => setSelectedKey(null)}
          onInvoked={handleInvoked}
        />
      );
    }
    return (
      <ReportedDetail
        theme={theme}
        frame={frame}
        padding={padding}
        agentId={agentId}
        entry={entry}
        argumentHint={entry.detail.argumentHint}
        note={catalog.id === "skills" ? REPORTED_SKILL_NOTE : null}
        backLabel={catalog.backLabel}
        onBack={() => setSelectedKey(null)}
        onInvoked={handleInvoked}
      />
    );
  }

  if (agentCwd == null) {
    return (
      <Frame frame={frame} theme={theme} padding={padding}>
        <Text style={styles.message}>This agent is no longer available.</Text>
      </Frame>
    );
  }

  if (query.isPending) {
    return (
      <Frame frame={frame} theme={theme} padding={padding}>
        <ActivityIndicator color={theme.colors.foregroundMuted} />
      </Frame>
    );
  }

  if (query.isError) {
    return (
      <Frame frame={frame} theme={theme} padding={padding}>
        <Text style={styles.error}>{(query.error as Error).message}</Text>
      </Frame>
    );
  }

  const reportedError = query.data.reported.error;
  const searching = search.trim().length > 0;

  return (
    <Frame frame={frame} theme={theme} padding={padding}>
      <View style={styles.search}>
        <Field
          theme={theme}
          icon="Search"
          value={search}
          onChangeText={setSearch}
          placeholder={catalog.searchPlaceholder}
          autoCorrect={false}
          autoCapitalize="none"
        />
      </View>
      {/* Every provider reaches this screen. A provider whose skill directories
          nobody has documented still reports what its session loaded, so the
          Skills list renders that and says where it came from. */}
      {catalog.id === "skills" && !query.data.scanned ? (
        <Text style={styles.note}>
          Skill files are only scanned for Claude, Codex, Hermes, and Antigravity. Everything below
          is what the {query.data.provider} session reported.
        </Text>
      ) : null}
      {reportedError ? <Text style={styles.reportedError}>{reportedError}</Text> : null}
      {sections.length === 0 && reportedError == null ? (
        <Text style={styles.message}>
          {searching ? catalog.noMatchMessage : catalog.emptyMessage}
        </Text>
      ) : null}
      <View style={styles.sections}>
        {sections.map((section, index) => (
          <TypeSectionView
            key={section.type}
            theme={theme}
            styles={styles}
            section={section}
            index={index}
            collapsed={prefs.collapsed.has(section.type)}
            searching={searching}
            sortable={sortable}
            onToggle={() => prefs.toggleCollapsed(section.type)}
            onSelect={setSelectedKey}
          />
        ))}
      </View>
    </Frame>
  );
}
