import { chmodSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";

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

/**
 * What the suite can and cannot observe on a platform, worded for the titles of the tests it
 * changes, so that a check that covers less than on Linux says so in every report.
 */
type PlatformLimits = {
  /** What the profile check covers, when that is less than the app's whole home folder. */
  profileScope: string | undefined;
  /** Why the hand-off of a link to the system cannot be observed, or undefined when it can. */
  linkHandOffUnobserved: string | undefined;
};

const LIMITS: Record<DesktopPlatform, PlatformLimits> = {
  // HOME and the XDG folders point into the run's temporary folder, and stand-ins for xdg-open
  // and xdg-settings record what the app hands to the desktop.
  linux: { profileScope: undefined, linkHandOffUnobserved: undefined },
  win32: {
    profileScope: "its data folder, moved there with --user-data-dir",
    // shell.openExternal goes through the Windows shell to the default browser, which nothing
    // on PATH can stand in for; an https link would open a real browser window on the runner.
    linkHandOffUnobserved:
      "the hand-off of an https link is not tried, since the Windows shell would open the runner's browser",
  },
  darwin: {
    profileScope:
      "its data folder, moved there with --user-data-dir; what macOS itself keeps for the app under ~/Library is not moved",
    // shell.openExternal goes through LaunchServices to the default browser, which nothing on
    // PATH can stand in for; an https link would open a real browser window on the runner.
    linkHandOffUnobserved:
      "the hand-off of an https link is not tried, since LaunchServices would open the runner's browser",
  },
};

/**
 * What the suite cannot observe on the platform it is told to test. Unlike appLocationFromEnv it
 * does not throw, so the tests can be named, and listed, without an app to test.
 */
export const platformLimits = (): PlatformLimits => {
  const named = PLATFORMS.find(candidate => candidate === process.env["DESKTOP_PLATFORM"]);
  const running = PLATFORMS.find(candidate => candidate === process.platform);
  return LIMITS[named ?? running ?? "linux"];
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

/**
 * The app's executable, found by the layout electron-builder gives each platform. On macOS this is
 * the executable inside the bundle, started directly rather than through `open`, so the suite gets
 * its output and its process.
 */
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

/** `value` quoted for /bin/sh. */
const shellQuote = (value: string) => `'${value.replaceAll("'", `'"'"'`)}'`;

/** How the app is started so that it keeps what it stores inside the run's temporary folder. */
export type IsolatedProfile = {
  env: NodeJS.ProcessEnv;
  args: string[];
  /** The file the stand-in link opener records into, or undefined where there is none. */
  openedFile: string | undefined;
};

/**
 * Environment and switches that keep everything the app stores inside `root`, so a run never
 * reads or writes a real profile and two runs never share one.
 */
export const isolatedProfile = (
  { platform }: DesktopAppLocation,
  root: string
): IsolatedProfile => {
  const env: NodeJS.ProcessEnv = { ...process.env, ELECTRON_ENABLE_LOGGING: "1" };
  // Switched off by the app's fuses anyway; removed so a runner's settings cannot matter.
  delete env["NODE_OPTIONS"];
  delete env["ELECTRON_RUN_AS_NODE"];
  if (platform === "linux") {
    return linuxProfile(env, root);
  }
  // Windows and macOS give the app its data folder from the system (the roaming AppData folder,
  // ~/Library/Application Support), not from the environment. Electron sets Chromium's user data
  // folder from --user-data-dir before the app's code runs (PreSandboxStartup in
  // shell/app/electron_main_delegate.cc), and app.getPath("userData"), where the main process
  // keeps its log and its single-instance lock, returns that folder.
  const args = [`--user-data-dir=${join(root, "profile")}`];
  if (platform === "darwin") {
    // With the EnableCookieEncryption fuse on, the main process asks the Keychain for the cookie
    // key as soon as its network service starts. Chromium's mock keychain, a switch for tests,
    // keeps the run out of the runner's login keychain and away from any Keychain prompt.
    args.push("--use-mock-keychain");
  }
  return { env, args, openedFile: undefined };
};

const linuxProfile = (env: NodeJS.ProcessEnv, root: string): IsolatedProfile => {
  // Electron keeps app data in $XDG_CONFIG_HOME/<productName>, the runner sets XDG_CONFIG_HOME
  // itself, and Chromium keeps its certificate store under $HOME/.pki.
  const home = join(root, "home");
  const xdg = {
    XDG_CONFIG_HOME: join(home, ".config"),
    XDG_CACHE_HOME: join(home, ".cache"),
    XDG_DATA_HOME: join(home, ".local", "share"),
    XDG_STATE_HOME: join(home, ".local", "state"),
  };
  for (const dir of [home, ...Object.values(xdg)]) {
    mkdirSync(dir, { recursive: true });
  }
  // shell.openExternal runs xdg-open, and registering the app's link schemes runs xdg-settings.
  // Stand-ins earlier on PATH record the call and open or change nothing on the runner.
  const bin = join(root, "bin");
  const openedFile = join(root, "opened-externally.txt");
  mkdirSync(bin);
  const standIns = {
    "xdg-open": `printf '%s\\n' "$1" >> ${shellQuote(openedFile)}`,
    "xdg-settings": `printf '%s\\n' "$*" >> ${shellQuote(join(root, "xdg-settings.txt"))}`,
  };
  for (const [name, body] of Object.entries(standIns)) {
    writeFileSync(join(bin, name), `#!/bin/sh\n${body}\nexit 0\n`);
    chmodSync(join(bin, name), 0o755);
  }
  return {
    env: { ...env, HOME: home, ...xdg, PATH: [bin, env["PATH"] ?? ""].join(delimiter) },
    args: [],
    openedFile,
  };
};
