import { createRequire } from "node:module";

import type * as AppIdentityModule from "../../public/appIdentity.js";
import type * as UpdatePolicyModule from "../../public/updatePolicy.js";

// updatePolicy.js is a CommonJS file shipped next to electron.js, so it is loaded the way the
// Electron main process loads it.
const {
  canVerifyUpdates,
  decideOfferedUpdate,
  initialUpdateState,
  reduceUpdateEvent,
  releasePageUrl,
  updaterSettingsFor,
} = createRequire(import.meta.url)("../../public/updatePolicy.js") as typeof UpdatePolicyModule;
const { NIGHTLY, STABLE } = createRequire(import.meta.url)(
  "../../public/appIdentity.js"
) as typeof AppIdentityModule;

describe("updaterSettingsFor", () => {
  it.each([STABLE, NIGHTLY])(
    "never installs an update on quit without the user's click",
    identity => {
      expect(updaterSettingsFor(identity).autoInstallOnAppQuit).toBe(false);
    }
  );

  it.each([STABLE, NIGHTLY])("downloads nothing before the policy allows it", identity => {
    expect(updaterSettingsFor(identity).autoDownload).toBe(false);
  });

  it.each([STABLE, NIGHTLY])("never allows a downgrade", identity => {
    expect(updaterSettingsFor(identity).allowDowngrade).toBe(false);
  });

  it("keeps a stable build away from prereleases and on the default channel", () => {
    expect(updaterSettingsFor(STABLE)).toMatchObject({ allowPrerelease: false, channel: null });
  });

  it("keeps a nightly on the nightly prereleases", () => {
    expect(updaterSettingsFor(NIGHTLY)).toMatchObject({
      allowPrerelease: true,
      channel: "nightly",
    });
  });
});

describe("canVerifyUpdates", () => {
  it("verifies a Windows update only when app-update.yml names a publisher", () => {
    expect(canVerifyUpdates({ platform: "win32", publisherName: ["Maroni contributors"] })).toBe(
      true
    );
    expect(canVerifyUpdates({ platform: "win32", publisherName: "Maroni contributors" })).toBe(
      true
    );
    expect(canVerifyUpdates({ platform: "win32" })).toBe(false);
    expect(canVerifyUpdates({ platform: "win32", publisherName: [] })).toBe(false);
    expect(canVerifyUpdates({ platform: "win32", publisherName: "" })).toBe(false);
  });

  it("verifies a macOS update only when the app is signed with a certificate Apple issued", () => {
    expect(canVerifyUpdates({ platform: "darwin", signedByAppleCertificate: true })).toBe(true);
    expect(canVerifyUpdates({ platform: "darwin", signedByAppleCertificate: false })).toBe(false);
    expect(canVerifyUpdates({ platform: "darwin" })).toBe(false);
  });

  it("never verifies a Linux update", () => {
    expect(
      canVerifyUpdates({
        platform: "linux",
        publisherName: ["Maroni contributors"],
        signedByAppleCertificate: true,
      })
    ).toBe(false);
  });
});

describe("decideOfferedUpdate", () => {
  const stable = (currentVersion: string, offeredVersion: unknown, canVerify = true) =>
    decideOfferedUpdate({
      updateChannel: STABLE.updateChannel,
      currentVersion,
      offeredVersion,
      canVerify,
    });
  const nightly = (currentVersion: string, offeredVersion: unknown, canVerify = false) =>
    decideOfferedUpdate({
      updateChannel: NIGHTLY.updateChannel,
      currentVersion,
      offeredVersion,
      canVerify,
    });

  it("downloads a newer stable release for a stable build that can verify it", () => {
    expect(stable("1.2.3", "1.2.4")).toBe("download");
    expect(stable("1.2.3", "1.10.0")).toBe("download");
  });

  it("only announces a newer stable release to a stable build that cannot verify it", () => {
    expect(stable("1.2.3", "1.2.4", false)).toBe("announce");
  });

  it("never gives a stable build a prerelease, whatever the feed returns", () => {
    expect(stable("1.2.3", "1.2.4-nightly.20261211.7")).toBe("ignore");
    expect(stable("1.2.3", "2.0.0-beta.1")).toBe("ignore");
    expect(stable("1.2.3", "1.2.4-nightly.20261211.7", false)).toBe("ignore");
  });

  it("ignores a version that is not newer", () => {
    expect(stable("1.2.3", "1.2.3")).toBe("ignore");
    expect(stable("1.2.3", "1.2.2")).toBe("ignore");
    expect(nightly("1.2.4-nightly.20261211.7", "1.2.4-nightly.20261211.7")).toBe("ignore");
  });

  it("announces a newer nightly to a nightly that cannot verify it", () => {
    expect(nightly("1.2.4-nightly.20261211.7", "1.2.4-nightly.20261212.8")).toBe("announce");
    // Identifiers that are numbers compare as numbers, not as text.
    expect(nightly("1.2.4-nightly.20261211.9", "1.2.4-nightly.20261211.10")).toBe("announce");
    expect(nightly("1.2.4-nightly.20261211.7", "1.2.5-nightly.20261211.8")).toBe("announce");
  });

  it("downloads a newer nightly only for a nightly that can verify it", () => {
    expect(nightly("1.2.4-nightly.20261211.7", "1.2.4-nightly.20261212.8", true)).toBe("download");
  });

  it("never downgrades a nightly", () => {
    expect(nightly("1.2.4-nightly.20261212.8", "1.2.4-nightly.20261211.7")).toBe("ignore");
    expect(nightly("1.2.4-nightly.20261211.10", "1.2.4-nightly.20261211.9")).toBe("ignore");
    expect(nightly("1.2.5-nightly.20261201.1", "1.2.4-nightly.20261211.7")).toBe("ignore");
  });

  it("never moves a nightly to a stable release or another prerelease channel", () => {
    expect(nightly("1.2.4-nightly.20261211.7", "1.2.4", true)).toBe("ignore");
    expect(nightly("1.2.4-nightly.20261211.7", "2.0.0", true)).toBe("ignore");
    expect(nightly("1.2.4-nightly.20261211.7", "1.2.5-beta.1", true)).toBe("ignore");
  });

  it("ignores versions it cannot read", () => {
    expect(stable("1.2.3", undefined)).toBe("ignore");
    expect(stable("1.2.3", "v1.2.4")).toBe("ignore");
    expect(stable("1.2.3", "1.2")).toBe("ignore");
    expect(stable("not a version", "1.2.4")).toBe("ignore");
  });
});

describe("releasePageUrl", () => {
  const updateConfig = { provider: "github", owner: "dvkam", repo: "maroni" };

  it("links the version's release in the repository the app updates from", () => {
    expect(releasePageUrl(updateConfig, "1.2.4-nightly.20261212.8")).toBe(
      "https://github.com/dvkam/maroni/releases/tag/v1.2.4-nightly.20261212.8"
    );
    expect(releasePageUrl({ ...updateConfig, owner: "someone", repo: "fork" }, "1.2.4")).toBe(
      "https://github.com/someone/fork/releases/tag/v1.2.4"
    );
  });

  it("links nothing outside github.com or for a version it cannot read", () => {
    expect(releasePageUrl({ ...updateConfig, provider: "generic" }, "1.2.4")).toBeNull();
    expect(releasePageUrl({ ...updateConfig, host: "example.com" }, "1.2.4")).toBeNull();
    expect(releasePageUrl({ ...updateConfig, owner: "dvkam/../evil" }, "1.2.4")).toBeNull();
    expect(releasePageUrl({ ...updateConfig, repo: ".." }, "1.2.4")).toBeNull();
    expect(releasePageUrl(updateConfig, "1.2.4/../../x")).toBeNull();
    expect(releasePageUrl(null, "1.2.4")).toBeNull();
  });
});

describe("reduceUpdateEvent", () => {
  const announced = {
    type: "announced",
    version: "1.2.4-nightly.20261212.8",
    releasePage: "https://github.com/dvkam/maroni/releases/tag/v1.2.4-nightly.20261212.8",
  } as const;

  it("does not install when the user asks before anything was downloaded", () => {
    expect(reduceUpdateEvent(initialUpdateState(), { type: "install-requested" })).toEqual({
      state: { downloadedVersion: null, announcedUpdate: null },
      action: "none",
    });
  });

  it("tells the renderer when an update has been downloaded", () => {
    expect(
      reduceUpdateEvent(initialUpdateState(), { type: "downloaded", version: "1.2.3" })
    ).toEqual({
      state: { downloadedVersion: "1.2.3", announcedUpdate: null },
      action: "notify-renderer",
    });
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

  it("stays quiet for a listening renderer when nothing was downloaded or announced", () => {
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

  it("announces an update it does not download", () => {
    expect(reduceUpdateEvent(initialUpdateState(), announced)).toEqual({
      state: {
        downloadedVersion: null,
        announcedUpdate: { version: announced.version, releasePage: announced.releasePage },
      },
      action: "announce-to-renderer",
    });
  });

  it("announces again to a renderer that starts listening later", () => {
    const { state } = reduceUpdateEvent(initialUpdateState(), announced);

    expect(reduceUpdateEvent(state, { type: "renderer-listening" })).toEqual({
      state,
      action: "announce-to-renderer",
    });
  });

  it("never installs an announced update", () => {
    const { state } = reduceUpdateEvent(initialUpdateState(), announced);

    expect(reduceUpdateEvent(state, { type: "install-requested" }).action).toBe("none");
  });

  it("ignores unknown events", () => {
    expect(
      reduceUpdateEvent(initialUpdateState(), { type: "bogus" } as unknown as Parameters<
        typeof reduceUpdateEvent
      >[1])
    ).toEqual({ state: { downloadedVersion: null, announcedUpdate: null }, action: "none" });
  });
});
