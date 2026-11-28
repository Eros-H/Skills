import { type PluginHostProps, useAgent, usePaseo, useRpc } from "@getpaseo/plugin/client";
import { copyText, useToast } from "@getpaseo/plugin/client/react-native";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";

import type { Catalog } from "./catalogs";
import { invocationText, sendInvocation } from "./invoke";
import { useSkillsQuery } from "./skills-query";
import { TypeFilterButton, TypeFilterMenu, TypePill } from "./source-type";
import {
  activeType,
  catalogEntries,
  countByType,
  filterEntries,
  type CatalogEntry,
  type CatalogType,
} from "../shared/catalog";
import { readSkill } from "../shared/skills";

type Theme = PluginHostProps["theme"];

// Menlo does not exist on Android, where an unknown family silently falls back
// to the default proportional font.
const MONO = Platform.select({ ios: "Menlo", default: "monospace" });

// The name's line box, stated rather than left to the font, because the type
// pill beside it takes the same number as its height.
const TITLE_LINE_HEIGHT = 20;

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
    back: { color: theme.colors.accent, marginBottom: padding },
    name: { color: theme.colors.foreground, fontSize: 18, marginBottom: 4 },
    description: { color: theme.colors.foregroundMuted, marginBottom: padding },
    path: { color: theme.colors.foregroundMuted, fontSize: 12, fontFamily: MONO },
    copy: { color: theme.colors.accent, marginTop: 4, marginBottom: padding },
    argsInput: {
      color: theme.colors.foreground,
      borderWidth: 1,
      borderColor: theme.colors.foregroundMuted,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 8,
      marginBottom: 8,
    },
    invoke: {
      backgroundColor: theme.colors.accent,
      borderRadius: 8,
      paddingVertical: 10,
      alignItems: "center" as const,
      marginBottom: padding,
    },
    invokeLabel: { color: theme.colors.accentForeground, fontSize: 15 },
    body: { color: theme.colors.foreground, fontFamily: MONO, fontSize: 12 },
    error: { color: theme.colors.statusDanger, marginBottom: padding },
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

/** The arguments field, error line, and Invoke button, shared by both detail screens. */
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
      <TextInput
        style={styles.argsInput}
        value={controls.args}
        onChangeText={controls.setArgs}
        placeholder="Arguments (optional)"
        placeholderTextColor={theme.colors.foregroundMuted}
        autoCorrect={false}
      />
      {controls.invokeError ? <Text style={styles.error}>{controls.invokeError}</Text> : null}
      <Pressable
        style={styles.invoke}
        disabled={controls.isInvoking}
        onPress={() => void controls.invoke(name)}
      >
        <Text style={styles.invokeLabel}>{controls.isInvoking ? "Sending…" : "Invoke"}</Text>
      </Pressable>
    </>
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
      <Pressable onPress={onBack}>
        <Text style={styles.back}>{backLabel}</Text>
      </Pressable>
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
              <Pressable
                onPress={() => {
                  // The path is `selectable` above, so a platform that denies
                  // programmatic copying still leaves long-press and OS Copy.
                  const path = query.data.path;
                  void copyText(path).then(
                    () => toast.show("Path copied", { variant: "success" }),
                    () => toast.error("Could not copy. Select the path and use Copy."),
                  );
                }}
              >
                <Text style={styles.copy}>Copy path</Text>
              </Pressable>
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
      <Pressable onPress={onBack}>
        <Text style={styles.back}>{backLabel}</Text>
      </Pressable>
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
  return {
    searchRow: {
      flexDirection: "row" as const,
      alignItems: "center" as const,
      gap: 8,
      marginBottom: 8,
    },
    search: {
      flex: 1,
      // A web input has an intrinsic width that would otherwise push the button out.
      minWidth: 0,
      color: theme.colors.foreground,
      backgroundColor: theme.colors.surface0,
      borderWidth: 1,
      borderColor: theme.colors.foregroundMuted,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    row: { paddingVertical: 10 },
    titleLine: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8 },
    name: {
      flexShrink: 1,
      color: theme.colors.foreground,
      fontSize: 15,
      lineHeight: TITLE_LINE_HEIGHT,
    },
    // Nested in the name, so one ellipsis ends the line and the name is the
    // last thing it reaches. Its own line height stays under the name's: a
    // second font on the same baseline sits a little off-centre, and at the
    // full height it would stretch the line past the pill beside it.
    hint: {
      color: theme.colors.foregroundMuted,
      fontSize: 13,
      lineHeight: TITLE_LINE_HEIGHT - 4,
      fontFamily: MONO,
    },
    description: { color: theme.colors.foregroundMuted, fontSize: 13, marginTop: 2 },
    note: { color: theme.colors.foregroundMuted, fontSize: 12, marginTop: 4, marginBottom: 6 },
    message: { color: theme.colors.foregroundMuted, marginTop: padding },
    error: { color: theme.colors.statusDanger },
    reportedError: {
      color: theme.colors.statusDanger,
      fontSize: 13,
      marginTop: 4,
      marginBottom: 6,
    },
  };
}

/**
 * The list, the search, the type filter, both detail screens and the invoke —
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
  const [selectedType, setSelectedType] = useState<CatalogType | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);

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
  const counts = useMemo(() => countByType(entries), [entries]);
  const type = activeType(counts, selectedType);
  const visible = useMemo(() => filterEntries(entries, { type, search }), [entries, type, search]);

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

  return (
    <Frame frame={frame} theme={theme} padding={padding}>
      <View style={styles.searchRow}>
        <TextInput
          style={styles.search}
          value={search}
          onChangeText={setSearch}
          placeholder={catalog.searchPlaceholder}
          placeholderTextColor={theme.colors.foregroundMuted}
          autoCorrect={false}
          autoCapitalize="none"
        />
        <TypeFilterButton
          theme={theme}
          active={type !== null}
          open={filterOpen}
          onPress={() => setFilterOpen((open) => !open)}
        />
      </View>
      {filterOpen ? (
        <TypeFilterMenu
          theme={theme}
          counts={counts}
          selected={type}
          onSelect={(next) => {
            setSelectedType(next);
            setFilterOpen(false);
          }}
        />
      ) : null}
      {/* Every provider reaches this screen. A provider whose skill directories
          nobody has documented still reports what its session loaded, so the
          Skills list renders that and says where it came from. */}
      {catalog.id === "skills" && !query.data.scanned ? (
        <Text style={styles.note}>
          Skill files are only scanned for Claude, Codex, and Hermes. Everything below is what the{" "}
          {query.data.provider} session reported.
        </Text>
      ) : null}
      {reportedError ? <Text style={styles.reportedError}>{reportedError}</Text> : null}
      {visible.length === 0 && reportedError == null ? (
        <Text style={styles.message}>
          {search.trim().length > 0 ? catalog.noMatchMessage : catalog.emptyMessage}
        </Text>
      ) : null}
      {visible.map((entry) => (
        <Pressable key={entry.key} style={styles.row} onPress={() => setSelectedKey(entry.key)}>
          <View style={styles.titleLine}>
            <Text style={styles.name} numberOfLines={1}>
              {entry.name}
              {entry.detail.kind === "reported" && entry.detail.argumentHint ? (
                <Text style={styles.hint}> {entry.detail.argumentHint}</Text>
              ) : null}
            </Text>
            <TypePill theme={theme} type={entry.type} height={TITLE_LINE_HEIGHT} />
          </View>
          <Text style={styles.description} numberOfLines={2}>
            {entry.description}
          </Text>
        </Pressable>
      ))}
    </Frame>
  );
}
