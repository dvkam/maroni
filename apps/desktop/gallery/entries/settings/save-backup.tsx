import { mockLedgerAccount } from "@maroni/core";
import { accountsActions } from "@maroni/state";
import { useEffect } from "react";

import { useSaveBackup } from "../../../src/utils/useSaveBackup";
import { defineEntry } from "../../entry";
import { addFixtureWallet } from "../../fixtures";

// The dialog of Download backup file, open as the Backup card, the Security section and the
// error page open it.
const SaveBackupDialog = () => {
  const { content, onOpen } = useSaveBackup();
  useEffect(() => {
    onOpen();
  }, [onOpen]);
  return content;
};

export default defineEntry({
  opens: "screen",
  cataloged: false,
  states: {
    // A wallet with a seed phrase: its password is verified, and encrypts the file.
    "wallet-password": {
      texts: ["Maroni Master Password", "Enter your master password for Maroni.", "Submit"],
      setup: addFixtureWallet,
      render: () => <SaveBackupDialog />,
    },
    // A wallet with a Ledger account only has no password: one is chosen for the file.
    "file-password": {
      texts: [
        "Backup File Password",
        "Choose a password for this backup file. You will need it to restore your wallet from the file. Maroni does not keep it.",
        "Confirm Password",
      ],
      setup: ({ store }) => {
        const ledger = mockLedgerAccount(0);
        store.dispatch(accountsActions.addAccount(ledger));
        store.dispatch(accountsActions.setCurrent(ledger.address.pkh));
        return Promise.resolve();
      },
      render: () => <SaveBackupDialog />,
    },
  },
});
