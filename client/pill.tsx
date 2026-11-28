import {
  type PluginButtonIconProps,
  type PluginButtonRegistration,
  type PluginClientContext,
} from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/react-native";
import { useEffect, useMemo } from "react";

import { followAgents, type AgentList, type AgentUpdate } from "./agents";
import { CATALOGS, type Catalog } from "./catalogs";
import { createCatalogPopover } from "./popover";
import { useSkillsQuery } from "./skills-query";
import { catalogEntries } from "../shared/catalog";

/**
 * Paseo draws the pill from a plain description — an icon, a label and a press
 * behaviour — so the count cannot come from a render. It comes from here: the
 * icon is the one part of the description that *is* a component, so it runs the
 * query and pushes the answer back into the label.
 *
 * That indirection buys the property the count needs. `contributePills`
 * registers pills for every agent on the host, but the host only mounts them
 * when that agent's composer is on screen, so the scan stays bounded to the
 * agents the user is looking at rather than to every agent that exists. An
 * agent's two pills ask through the same query key, so they share one scan.
 *
 * The count is the number of rows the pill's own list holds — what the badge
 * promises. The label is deliberately the bare title until the query answers:
 * a pill that reads `0` for a second on every mount is worse than one that
 * reads `Skills` and then turns into its number.
 *
 * Once known, the count replaces the title rather than following it. The host
 * caps a composer pill at 160 points, which `Commands` plus two digits already
 * overflows, and the ellipsis it draws then eats the number. The title stays
 * the pill's tooltip and accessible name, and the icon tells the two apart.
 */
function createPillIcon(
  catalog: Catalog,
  agentId: string,
  pill: { current?: PluginButtonRegistration },
) {
  return function CatalogPillIcon({ size, color }: PluginButtonIconProps) {
    const query = useSkillsQuery(agentId);
    const label = useMemo(
      () =>
        query.data
          ? String(catalogEntries(query.data, catalog.id).length)
          : catalog.title,
      [query.data],
    );

    // Updating an already-removed registration is a documented no-op, so an
    // agent that goes away mid-query needs no teardown here.
    useEffect(() => {
      pill.current?.update({ label });
    }, [pill, label]);

    return <Icon name={catalog.icon} size={size} color={color} />;
  };
}

/**
 * A Skills pill and a Commands pill per agent, each opening a popover over that
 * agent's composer that lists its entries and runs one; a button in the popover
 * opens the catalog's full tab.
 *
 * The client entry runs once per installation per connected app, so this owns
 * the whole set: it seeds from the agents that already exist, follows the update
 * stream for the rest, and removes every registration on teardown.
 */
export function contributePills(client: PluginClientContext) {
  // An agent's pills are registered and removed as one set, so the agent-following
  // below tracks agents and never has to know how many pills each one has.
  const pills = new Map<
    string,
    { workspaceId: string; registrations: PluginButtonRegistration[] }
  >();
  let stopped = false;
  const popovers = CATALOGS.map((catalog) => ({
    catalog,
    Popover: createCatalogPopover(catalog, (target) => client.openPanel(catalog.id, target)),
  }));

  function addPills(agentId: string, workspaceId: string) {
    if (stopped) return;
    // Agent updates fire on every turn of every agent. Nothing in a pill
    // depends on the snapshot, so re-registering would only unmount the icon
    // and refire its query — and Paseo rejects a duplicate id outright. Only a
    // move to another workspace needs a new registration, since it is baked in.
    const current = pills.get(agentId);
    if (current?.workspaceId === workspaceId) return;
    if (current) removePills(agentId);

    const registrations = popovers.map(({ catalog, Popover }) => {
      // The icon needs the registration that is about to be created from it, so
      // it reaches the registration through this box rather than through a prop.
      const pill: { current?: PluginButtonRegistration } = {};
      pill.current = client.addComposerPill({
        id: catalog.id,
        workspaceId,
        agentId,
        button: {
          // What the pill reads before the count is known, and its accessible
          // name throughout.
          title: catalog.title,
          label: catalog.title,
          icon: createPillIcon(catalog, agentId, pill),
          behavior: { kind: "popover", Content: Popover },
        },
      });
      return pill.current;
    });
    pills.set(agentId, { workspaceId, registrations });
  }

  function removePills(agentId: string) {
    pills.get(agentId)?.registrations.forEach((registration) => registration.remove());
    pills.delete(agentId);
  }

  function applyUpdate(update: AgentUpdate) {
    if (update.kind === "remove") {
      removePills(update.agentId);
      return;
    }
    const { id, workspaceId } = update.agent;
    if (workspaceId) addPills(id, workspaceId);
  }

  // A snapshot arrives first and again after every reconnect, and replaces the
  // set: agents it no longer lists lose their pill, unchanged ones keep theirs.
  function applySnapshot(list: AgentList) {
    if (stopped) return;
    const listed = new Map<string, string>();
    list.entries.forEach(({ agent }) => {
      if (agent.workspaceId) listed.set(agent.id, agent.workspaceId);
    });
    [...pills.keys()].forEach((agentId) => {
      if (!listed.has(agentId)) removePills(agentId);
    });
    listed.forEach((workspaceId, agentId) => addPills(agentId, workspaceId));
  }

  const unfollow = followAgents(
    client.paseo,
    { snapshot: applySnapshot, update: applyUpdate },
    () => {
      const unsubscribe = client.paseo.agents.subscribe(applyUpdate);

      // `subscribe` only reports change. Without this seed, an agent that was
      // already sitting idle when the app connected would have no pill until it
      // next did something.
      client.paseo.agents
        .list()
        .then((result) => {
          // A `for…of` body would capture the loop binding, not the entry.
          result.entries.forEach(({ agent }) => {
            if (agent.workspaceId) addPills(agent.id, agent.workspaceId);
          });
        })
        .catch((error: unknown) => {
          console.error("skills: could not seed composer pills", error);
        });
      return unsubscribe;
    },
  );

  return () => {
    stopped = true;
    unfollow();
    pills.forEach((pill) => pill.registrations.forEach((registration) => registration.remove()));
    pills.clear();
  };
}
