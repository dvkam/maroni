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

// Every desktop wallet has a password, Ledger and social ones included, so the wallet's password
// is the one asked for: there is no other to choose for the file.
export default defineEntry({
  opens: "screen",
  cataloged: false,
  states: {
    // Its password is verified, and encrypts the file.
    "wallet-password": {
      texts: ["Maroni Master Password", "Enter your master password for Maroni.", "Submit"],
      setup: addFixtureWallet,
      render: () => <SaveBackupDialog />,
    },
  },
});
