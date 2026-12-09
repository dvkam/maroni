import { createRequire } from "node:module";

import type * as UpdatePolicyModule from "../../public/updatePolicy.js";

// updatePolicy.js is a CommonJS file shipped next to electron.js, so it is loaded the way the
// Electron main process loads it.
const { UPDATER_SETTINGS, initialUpdateState, reduceUpdateEvent } = createRequire(import.meta.url)(
  "../../public/updatePolicy.js"
) as typeof UpdatePolicyModule;

describe("UPDATER_SETTINGS", () => {
  it("never installs a downloaded update on quit without the user's click", () => {
    expect(UPDATER_SETTINGS.autoInstallOnAppQuit).toBe(false);
  });

  it("keeps downloading in the background so the update is ready when the user asks", () => {
    expect(UPDATER_SETTINGS.autoDownload).toBe(true);
  });
});

describe("reduceUpdateEvent", () => {
  it("does not install when the user asks before anything was downloaded", () => {
    expect(reduceUpdateEvent(initialUpdateState(), { type: "install-requested" })).toEqual({
      state: { downloadedVersion: null },
      action: "none",
    });
  });

  it("tells the renderer when an update has been downloaded", () => {
    expect(
      reduceUpdateEvent(initialUpdateState(), { type: "downloaded", version: "1.2.3" })
    ).toEqual({ state: { downloadedVersion: "1.2.3" }, action: "notify-renderer" });
  });

  it("tells a renderer that starts listening after the download finished", () => {
    const { state } = reduceUpdateEvent(initialUpdateState(), {
      type: "downloaded",
      version: "1.2.3",
    });

    expect(reduceUpdateEvent(state, { type: "renderer-listening" })).toEqual({
      state,
      action: "notify-renderer",
    });
  });

  it("stays quiet for a listening renderer when nothing was downloaded", () => {
    expect(reduceUpdateEvent(initialUpdateState(), { type: "renderer-listening" }).action).toBe(
      "none"
    );
  });

  it("installs a downloaded update only when the user asks", () => {
    const { state } = reduceUpdateEvent(initialUpdateState(), {
      type: "downloaded",
      version: "1.2.3",
    });

    expect(reduceUpdateEvent(state, { type: "install-requested" }).action).toBe("quit-and-install");
  });

  it("ignores unknown events", () => {
    expect(
      reduceUpdateEvent(initialUpdateState(), { type: "bogus" } as unknown as Parameters<
        typeof reduceUpdateEvent
      >[1])
    ).toEqual({ state: { downloadedVersion: null }, action: "none" });
  });
});
