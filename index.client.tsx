import type { PluginClientContext } from "@getpaseo/plugin/client";

import { CATALOGS } from "./client/catalogs";
import { createCatalogPanel } from "./client/panel";
import { contributePills } from "./client/pill";

export default function contribute(client: PluginClientContext) {
  // Skills and Commands each get a tab and the Command Center item that opens
  // it; the item is the keyboard path to the tab the pill reaches from the
  // composer.
  CATALOGS.forEach((catalog) => {
    client.addWorkspacePanel({
      id: catalog.id,
      title: catalog.title,
      icon: catalog.icon,
      context: "agent",
      Component: createCatalogPanel(catalog),
    });
    client.addCommandCenterItem({
      id: `open-${catalog.id}`,
      title: catalog.title,
      icon: catalog.icon,
      keywords: catalog.keywords,
      context: "agent",
      onSelect: ({ openPanel }) => {
        openPanel(catalog.id);
      },
    });
  });
  return contributePills(client);
}
