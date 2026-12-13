import { HomeView } from "../../../src/views/home/HomeView";
import { type GalleryFixture, defineEntry } from "../../entry";
import { addFixtureWallet } from "../../fixtures";

type Update = { version: string; releasePage: string };

const UPDATE: Update = {
  version: "9.9.9",
  releasePage: "https://github.com/dvkam/maroni/releases/tag/v9.9.9",
};

// What Electron's preload script tells the side menu's update button (public/preload.js): a
// newer version this build can only announce, or one it has downloaded and can install.
const electronSays =
  ({ announced, downloaded }: { announced?: Update; downloaded?: boolean }) =>
  async (fixture: GalleryFixture) => {
    await addFixtureWallet(fixture);
    window.electronAPI = {
      clipboardWriteText: async () => {},
      clipboardClear: () => {},
      onDeeplink: () => {},
      onLockRequested: () => {},
      onAppUpdateAnnounced: callback => {
        if (announced !== undefined) {
          callback(announced);
        }
      },
      onAppUpdateDownloaded: callback => {
        if (downloaded === true) {
          callback();
        }
      },
      installAppUpdateAndQuit: async () => {},
      wipeLocalData: () => Promise.resolve({ status: "wiped" }),
      saveReportAsPdf: () => Promise.resolve({ status: "cancelled" }),
    };
  };

// The update notice at the bottom of the side menu, next to the accounts page.
export default defineEntry({
  opens: "page",
  path: "/home",
  cataloged: false,
  states: {
    announced: {
      texts: ["Version 9.9.9 is available.", "Open release page"],
      setup: electronSays({ announced: UPDATE }),
      render: () => <HomeView />,
    },
    downloaded: {
      texts: ["Update Maroni"],
      setup: electronSays({ downloaded: true }),
      render: () => <HomeView />,
    },
  },
});
