import { useEffect } from "react";

import { IncompleteWipe } from "../../../src/components/Offboarding/IncompleteWipe";
import {
  OffboardingModalFrame,
  useOffboardingModal,
} from "../../../src/components/Offboarding/useOffboardingModal";
import { type GalleryFixture, defineEntry } from "../../entry";
import { addFixtureWallet } from "../../fixtures";

// The dialog as Off-board Wallet in the settings opens it.
const OpenedDialog = () => {
  const { modalElement, onOpen } = useOffboardingModal();
  useEffect(() => {
    onOpen();
  }, [onOpen]);
  return modalElement;
};

// The main process in the gallery cannot delete all of its files, however often it is asked.
const mainProcessCannotWipe = async (fixture: GalleryFixture) => {
  await addFixtureWallet(fixture);
  window.electronAPI = {
    clipboardWriteText: async () => {},
    clipboardClear: () => {},
    onDeeplink: () => {},
    onLockRequested: () => {},
    onAppUpdateAnnounced: () => {},
    onAppUpdateDownloaded: () => {},
    installAppUpdateAndQuit: async () => {},
    wipeLocalData: () => Promise.resolve({ status: "incomplete" }),
    saveReportAsPdf: () => Promise.resolve({ status: "cancelled" }),
  };
};

// In the app the page reloads after Continue; the gallery records the choice instead, for its test.
const recordFinish = () => {
  document.documentElement.dataset["offboardingFinished"] = "true";
};

// Off-board Wallet from the advanced settings: the form, and what it shows when the main process
// could not delete all of its files, after the wallet was removed from the app. The dialog opens
// in its own frame rather than the app's shared modal, so it is shown on its own, as the gallery
// shows the dialogs that open in that modal.
export default defineEntry({
  opens: "screen",
  cataloged: false,
  states: {
    form: {
      texts: [
        "Off-board Wallet",
        "This removes your accounts, contacts, settings and cached data from this computer.",
      ],
      setup: addFixtureWallet,
      render: () => <OpenedDialog />,
    },
    incomplete: {
      texts: ["Some data may remain on this computer", "Try again", "Continue"],
      setup: mainProcessCannotWipe,
      render: () => (
        <OffboardingModalFrame isLocked isOpen onClose={() => {}}>
          <IncompleteWipe onFinish={recordFinish} />
        </OffboardingModalFrame>
      ),
    },
  },
});
