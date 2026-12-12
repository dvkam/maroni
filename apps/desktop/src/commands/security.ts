import { type CommandDefinition, type CommandMeta } from "@maroni/core";
import { z } from "zod";

import { noInput, requireNoModal, requireWallet } from "./guards";
import { type DesktopCommandHost } from "./host";
import { SETTINGS_SECURITY_SECTION_ID } from "../views/settings/SettingsView";

const output = z.object({ screen: z.literal("settings"), section: z.literal("security") });

/**
 * Shows the Settings screen, as Settings in the side menu does, scrolled to its Security section.
 * It turns nothing on or off: the section's buttons are for the person. The screen does not
 * change behind an open dialog, which may be a request waiting for the person.
 */
export const securityCommand = (
  meta: CommandMeta,
  host: DesktopCommandHost
): CommandDefinition<undefined, z.infer<typeof output>> => ({
  ...meta,
  input: noInput,
  output,
  handler: async () => {
    requireWallet(host);
    requireNoModal(host);
    await host.navigate("/settings");
    await host.scrollTo(SETTINGS_SECURITY_SECTION_ID);
    return { screen: "settings" as const, section: "security" as const };
  },
});
