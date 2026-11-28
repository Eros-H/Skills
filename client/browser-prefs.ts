import { useSettings } from "@getpaseo/plugin/client";
import { useCallback, useEffect, useMemo, useState } from "react";

import {
  browserPrefsSettings,
  DEFAULT_BROWSER_PREFS,
  type BrowserPrefs,
} from "../shared/browser-settings";
import { resolveTypeOrder, type CatalogId, type CatalogType } from "../shared/catalog";

/**
 * The type sections' order and collapse state for one list, read from and
 * written to the device's settings.
 *
 * Writes are optimistic: the change shows at once, and the saved document takes
 * over again once settings report a new revision. A save that fails — another
 * screen saved first, or settings are still loading — leaves the change on this
 * screen only, which is the right failure for a display preference.
 */
export function useBrowserPrefs(catalog: CatalogId) {
  const settings = useSettings(browserPrefsSettings);
  const [pending, setPending] = useState<BrowserPrefs | null>(null);

  const revision = "revision" in settings ? settings.revision : null;
  useEffect(() => {
    setPending(null);
  }, [revision]);

  const prefs: BrowserPrefs =
    pending ?? (settings.status === "ready" ? settings.values : DEFAULT_BROWSER_PREFS);

  const save = useCallback(
    (next: BrowserPrefs) => {
      setPending(next);
      // An invalid document still carries a revision, so the next save repairs it.
      if (revision !== null) void settings.save(next, revision);
    },
    [settings, revision],
  );

  const typeOrder = useMemo(() => resolveTypeOrder(prefs.typeOrder), [prefs.typeOrder]);
  const collapsed = useMemo(() => new Set(prefs.collapsed[catalog]), [prefs.collapsed, catalog]);

  const setTypeOrder = useCallback(
    (order: readonly CatalogType[]) => save({ ...prefs, typeOrder: [...order] }),
    [prefs, save],
  );

  const toggleCollapsed = useCallback(
    (type: CatalogType) => {
      const current = prefs.collapsed[catalog];
      const next = current.includes(type)
        ? current.filter((value) => value !== type)
        : [...current, type];
      save({ ...prefs, collapsed: { ...prefs.collapsed, [catalog]: next } });
    },
    [prefs, save, catalog],
  );

  return { typeOrder, collapsed, setTypeOrder, toggleCollapsed };
}
