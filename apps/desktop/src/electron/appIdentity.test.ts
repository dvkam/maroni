import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

import type * as AppIdentityModule from "../../public/appIdentity.js";

// appIdentity.js is a CommonJS file shipped next to electron.js, so it is loaded the way the
// Electron main process loads it.
const { APP_ID } = createRequire(import.meta.url)(
  "../../public/appIdentity.js"
) as typeof AppIdentityModule;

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
