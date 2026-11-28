import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

import { CATALOG_TYPES } from "./catalog";

/**
 * How the user arranged the browsers' type sections on this device: the order
 * they dragged the sections into, and which ones each list has collapsed.
 *
 * Types are stored as plain strings rather than the `CatalogType` enum, so a
 * document written by a build with a different set of types still parses;
 * `resolveTypeOrder` is what turns the stored order back into a full one.
 *
 * One order serves both lists — a type is the same thing in Skills and in
 * Commands — while collapsing is per list, since Commands holds only Built-in
 * and collapsing it there should not hide Built-in skills.
 */
export const BrowserPrefsSchema = z.object({
  typeOrder: z.array(z.string()).default([...CATALOG_TYPES]),
  collapsed: z
    .object({
      skills: z.array(z.string()).default([]),
      commands: z.array(z.string()).default([]),
    })
    .default({ skills: [], commands: [] }),
});

export type BrowserPrefs = z.infer<typeof BrowserPrefsSchema>;

export const DEFAULT_BROWSER_PREFS: BrowserPrefs = BrowserPrefsSchema.parse({});

/**
 * Device scope, as Paseo's own sidebar keeps its section state: how a list is
 * folded is a matter of the screen it is read on. Device settings live in the
 * app, so the daemon registers nothing.
 */
export const browserPrefsSettings = defineSettings({
  id: "browser-prefs",
  scope: "device",
  version: 1,
  schema: BrowserPrefsSchema,
});
