import { useSearch } from "@tanstack/react-router";
import { type CommandDefinition, type CommandMeta } from "@maroni/core";
import { useAllAccounts } from "@maroni/state";
import { useState } from "react";
import { z } from "zod";

import { noInput, requireNoModal, requireWallet } from "./guards";
import { type DesktopCommandHost } from "./host";
import { type ExportActivityModal } from "../components/ExportActivity/ExportActivityModal";

const output = z.object({ modal: z.literal("export-activity") });

/**
 * The export dialog for the accounts the Operations screen shows: those its account filter
 * names, or every account when it names none (useAccountsFilter).
 */
const ExportShownAccounts = ({ Dialog }: { Dialog: typeof ExportActivityModal }) => {
  const allAccounts = useAllAccounts();
  const { accounts: filter = [] } = useSearch({ from: "__root__" });
  // The dialog takes the accounts it starts with once, as the Export button gives them.
  const [accounts] = useState(() => {
    const shown = allAccounts.filter(account => filter.includes(account.address.pkh));
    return shown.length > 0 ? shown : allAccounts;
  });
  return <Dialog accounts={accounts} />;
};

const requireExportOffered = (host: DesktopCommandHost) => {
  requireWallet(host);
  requireNoModal(host);
};

/**
 * Opens the export dialog the Export button of the Operations screen opens. It exports nothing:
 * the person chooses the accounts, time frame and format, and starts the export.
 */
export const exportActivityCommand = (
  meta: CommandMeta,
  host: DesktopCommandHost
): CommandDefinition<undefined, z.infer<typeof output>> => ({
  ...meta,
  input: noInput,
  output,
  handler: async () => {
    requireExportOffered(host);
    const { ExportActivityModal: Dialog } =
      await import("../components/ExportActivity/ExportActivityModal");
    // Another dialog may have opened while the dialog was loading.
    requireExportOffered(host);
    await host.openModal(<ExportShownAccounts Dialog={Dialog} />, {
      modalId: "export-activity",
    });
    return { modal: "export-activity" as const };
  },
});
