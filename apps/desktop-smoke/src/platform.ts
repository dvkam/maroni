import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/** The platforms electron-builder packages the desktop app for, named as Node names them. */
export type DesktopPlatform = "linux" | "darwin" | "win32";

const PLATFORMS: readonly DesktopPlatform[] = ["linux", "darwin", "win32"];

/** What the suite tests: an unpacked app as electron-builder leaves it in apps/desktop/dist. */
export type DesktopAppLocation = {
  /** linux-unpacked, win-unpacked, or the mac / mac-arm64 folder that holds the .app bundle. */
  appDir: string;
  platform: DesktopPlatform;
};

/**
 * The unpacked app and its platform, from DESKTOP_APP_DIR and DESKTOP_PLATFORM. Both are inputs
 * rather than guesses, so a build job of any platform can point the suite at what it just built.
 */
export const appLocationFromEnv = (): DesktopAppLocation => {
  const appDir = process.env["DESKTOP_APP_DIR"];
  const platform = process.env["DESKTOP_PLATFORM"];
  if (appDir === undefined || appDir === "") {
    throw new Error(
      "Set DESKTOP_APP_DIR to the unpacked app electron-builder wrote, such as apps/desktop/dist/linux-unpacked"
    );
  }
  const known = PLATFORMS.find(candidate => candidate === platform);
  if (known === undefined) {
    throw new Error(`Set DESKTOP_PLATFORM to one of ${PLATFORMS.join(", ")}`);
  }
  // A packaged app only runs on the platform it was built for.
  if (known !== process.platform) {
    throw new Error(`DESKTOP_PLATFORM is ${known}, but the suite runs on ${process.platform}`);
  }
  return { appDir, platform: known };
};

const onlyOne = (candidates: string[], what: string, where: string): string => {
  const [first, ...rest] = candidates;
  if (first === undefined || rest.length > 0) {
    throw new Error(
      `Expected exactly one ${what} in ${where}, found ${candidates.length}: ${candidates.join(", ")}`
    );
  }
  return first;
};

const macBundle = (appDir: string): string =>
  join(
    appDir,
    onlyOne(
      readdirSync(appDir).filter(name => name.endsWith(".app")),
      "app bundle",
      appDir
    )
  );

/** The app's executable, found by the layout electron-builder gives each platform. */
export const executableIn = ({ appDir, platform }: DesktopAppLocation): string => {
  if (platform === "win32") {
    const exes = readdirSync(appDir).filter(name => name.toLowerCase().endsWith(".exe"));
    return join(appDir, onlyOne(exes, ".exe", appDir));
  }
  if (platform === "darwin") {
    const macOS = join(macBundle(appDir), "Contents", "MacOS");
    return join(macOS, onlyOne(readdirSync(macOS), "executable", macOS));
  }
  // Next to the Linux executable are Electron's helpers and shared libraries.
  const helpers = new Set(["chrome-sandbox", "chrome_crashpad_handler"]);
  const executables = readdirSync(appDir, { withFileTypes: true })
    .filter(entry => entry.isFile() && !helpers.has(entry.name))
    .filter(entry => !/\.so(?:\.\d+)*$/.test(entry.name))
    .map(entry => join(appDir, entry.name))
    .filter(file => (statSync(file).mode & 0o111) !== 0);
  return onlyOne(executables, "executable", appDir);
};

const resourcesDir = ({ appDir, platform }: DesktopAppLocation): string =>
  platform === "darwin"
    ? join(macBundle(appDir), "Contents", "Resources")
    : join(appDir, "resources");

/**
 * The host the packaged app's updater asks for releases, read from the app-update.yml
 * electron-builder packaged with it, or undefined when the build has no update feed.
 */
export const updateFeedHost = (location: DesktopAppLocation): string | undefined => {
  let config: string;
  try {
    config = readFileSync(join(resourcesDir(location), "app-update.yml"), "utf8");
  } catch {
    return undefined;
  }
  const field = (name: string) =>
    new RegExp(`^${name}:[ \\t]*["']?([^"'\\r\\n]+?)["']?[ \\t]*$`, "m").exec(config)?.[1];
  const url = field("url");
  if (url !== undefined) {
    return new URL(url).host;
  }
  // electron-updater's GitHub provider reads its feed from github.com unless a host is given.
  return field("provider") === "github" ? (field("host") ?? "github.com") : undefined;
};
