import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

import type * as NightlyBuilderConfigModule from "../../electron-builder.nightly.js";
import type * as AppIdentityModule from "../../public/appIdentity.js";

// appIdentity.js is a CommonJS file shipped next to electron.js, so it is loaded the way the
// Electron main process loads it.
const { APP_ID, IDENTITY, NIGHTLY, STABLE, identityOf } = createRequire(import.meta.url)(
  "../../public/appIdentity.js"
) as typeof AppIdentityModule;
// electron-builder loads its JavaScript configuration the same way.
const nightlyBuilderConfig = createRequire(import.meta.url)(
  "../../electron-builder.nightly.js"
) as typeof NightlyBuilderConfigModule;

const desktopRoot = join(import.meta.dirname, "../..");
const read = (file: string) => readFileSync(join(desktopRoot, file), "utf8");

const builderConfigs = ["electron-builder.yml", "electron-builder.dev.yml"];
const mainProcess = read("public/electron.js");

// The identity settings in the electron-builder files are plain `key: value` lines, which is all
// these helpers read.
const topLevelValue = (yaml: string, key: string) =>
  new RegExp(`^${key}:[ \\t]*(\\S+)[ \\t]*$`, "m").exec(yaml)?.[1];
const sectionValue = (yaml: string, section: string, key: string) => {
  const block =
    new RegExp(`^${section}:\\r?\\n((?:[ \\t]+.*(?:\\r?\\n|$))*)`, "m").exec(yaml)?.[1] ?? "";
  return new RegExp(`^[ \\t]+${key}:[ \\t]*(\\S+)[ \\t]*$`, "m").exec(block)?.[1];
};

describe("application id", () => {
  it("is Maroni's own", () => {
    expect(APP_ID).toBe("wtf.maroni.desktop");
  });

  it.each(builderConfigs)("is the appId %s packages the app under", file => {
    expect(topLevelValue(read(file), "appId")).toBe(APP_ID);
  });

  it("is the Windows package identity", () => {
    expect(sectionValue(read("electron-builder.yml"), "appx", "identityName")).toBe(APP_ID);
  });

  it("is the AppUserModelID the main process sets on Windows", () => {
    expect(mainProcess).toMatch(/^const \{ APP_ID \} = require\("\.\/appIdentity"\);$/m);
    expect(mainProcess).toMatch(/\bapp\.setAppUserModelId\(APP_ID\);/);
  });

  it.each([...builderConfigs, "package.json"])("leaves no upstream identity in %s", file => {
    expect(read(file)).not.toMatch(/trilitech|trili\.tech/i);
  });
});

describe("data folder", () => {
  // Electron keeps the app's data, the encrypted wallet included, in a folder named after
  // productName in package.json (userData). A different name would leave installed wallets behind.
  it("is named Maroni", () => {
    expect((JSON.parse(read("package.json")) as { productName?: string }).productName).toBe(
      "Maroni"
    );
  });

  it("is not renamed or moved by the main process", () => {
    expect(mainProcess).not.toMatch(/\bapp\.(?:setName|setPath)\(|\bapp\.name\s*=/);
  });
});

const packageJson = JSON.parse(read("package.json")) as { name?: string; productName?: string };

// The schemes listed under protocols in an electron-builder file.
const protocolSchemes = (yaml: string) => {
  const block = /^protocols:\r?\n((?:[ \t]+.*(?:\r?\n|$))*)/m.exec(yaml)?.[1]?.split(/\r?\n/) ?? [];
  return block.flatMap(line => /^[ \t]+-[ \t]+(\S+)[ \t]*$/.exec(line)?.[1] ?? []);
};

// electron-builder derives the Linux executable, the Windows install folder and the updater's
// download folder from the package name with characters such as "/" removed.
const nameElectronBuilderDerives = (packageName: string) => packageName.replace(/\//g, "");

describe("stable identity", () => {
  it("is exactly the identity the stable app has always had", () => {
    expect(STABLE).toEqual({
      id: "wtf.maroni.desktop",
      name: "Maroni",
      packageName: "@maroni/desktop",
      linkSchemes: ["maroni", "umami"],
      updateChannel: null,
    });
  });

  it("is what package.json and electron-builder.yml package the stable app as", () => {
    expect(STABLE.name).toBe(packageJson.productName);
    expect(STABLE.packageName).toBe(packageJson.name);
    expect(protocolSchemes(read("electron-builder.yml")).toSorted()).toEqual(
      [...STABLE.linkSchemes].toSorted()
    );
  });

  it("is the identity of every build that is not named as a nightly", () => {
    expect(IDENTITY).toBe(STABLE);
    expect(identityOf("Maroni")).toBe(STABLE);
    expect(identityOf(undefined)).toBe(STABLE);
  });
});

describe("nightly identity", () => {
  it("is pinned", () => {
    expect(NIGHTLY).toEqual({
      id: "wtf.maroni.desktop.nightly",
      name: "Maroni Nightly",
      packageName: "maroni-nightly",
      linkSchemes: [],
      updateChannel: "nightly",
    });
  });

  it("keeps its data in a folder named Maroni Nightly", () => {
    expect(nightlyBuilderConfig.extraMetadata.productName).toBe("Maroni Nightly");
  });

  it("differs from the stable identity wherever the two could collide", () => {
    expect(NIGHTLY.id.toLowerCase()).not.toBe(STABLE.id.toLowerCase());
    // Data folders and app bundles: macOS and Windows file names ignore case.
    expect(NIGHTLY.name.toLowerCase()).not.toBe(STABLE.name.toLowerCase());
    expect(nameElectronBuilderDerives(NIGHTLY.packageName).toLowerCase()).not.toBe(
      nameElectronBuilderDerives(STABLE.packageName).toLowerCase()
    );
    expect(NIGHTLY.linkSchemes.filter(scheme => STABLE.linkSchemes.includes(scheme))).toEqual([]);
    expect(NIGHTLY.updateChannel).not.toBe(STABLE.updateChannel);
  });

  it("is what electron-builder.nightly.js packages a nightly as", () => {
    expect(nightlyBuilderConfig).toEqual({
      extends: "electron-builder.yml",
      appId: NIGHTLY.id,
      productName: NIGHTLY.name,
      extraMetadata: { productName: NIGHTLY.name, name: NIGHTLY.packageName },
      protocols: [],
      appx: { identityName: NIGHTLY.id },
      deb: { artifactName: "${name}_${version}_${arch}.${ext}" },
      publish: { channel: NIGHTLY.updateChannel, releaseType: "prerelease" },
    });
  });

  it("is recognised by the main process of a nightly build", () => {
    expect(identityOf(nightlyBuilderConfig.extraMetadata.productName)).toBe(NIGHTLY);
  });
});

describe("link schemes", () => {
  it("are registered and accepted only for the running identity", () => {
    expect(mainProcess).toMatch(/^\s*for \(const scheme of IDENTITY\.linkSchemes\) \{$/m);
    expect(mainProcess).not.toMatch(/["'](?:maroni|umami):\/\//);
  });
});
