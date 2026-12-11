import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import {
  type Dirent,
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { createInterface } from "node:readline";

import {
  type Browser,
  type BrowserContext,
  type BrowserType,
  type Page,
  type Request,
} from "@playwright/test";

import { type DesktopAppLocation, executableIn } from "./platform";
import { RefusingProxy } from "./proxy";

/** The file the main process logs to, in its data folder (see public/electron.js). */
const MAIN_LOG_NAME = "maroni-desktop.log";

const STARTUP_TIMEOUT_MS = 60_000;

const sleep = async (ms: number) => {
  await new Promise(resolve => {
    setTimeout(resolve, ms);
  });
};

/**
 * Files called `name` in `dir` and its subfolders, `depth` levels down. The running app adds and
 * removes folders in its profile at any time, so one that vanishes while it is read is skipped.
 */
const filesNamed = (name: string, dir: string, depth: number): string[] => {
  let entries: Dirent[];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isFile() && entry.name === name) {
      return [path];
    }
    return entry.isDirectory() && depth > 0 ? filesNamed(name, path, depth - 1) : [];
  });
};

/** Whether a request of the page goes anywhere but the app's own files. */
const external = (request: Request) => !/^(?:app|data|blob):/.test(request.url());

/** `value` quoted for /bin/sh. */
const shellQuote = (value: string) => `'${value.replaceAll("'", `'"'"'`)}'`;

/**
 * The packaged desktop app, started by the suite with a profile of its own and every network
 * connection refused, and attached to over the Chrome DevTools Protocol.
 *
 * Playwright's _electron.launch cannot drive a packaged build: it starts the app with --inspect and
 * waits for the Node inspector, which the EnableNodeCliInspectArguments fuse (scripts/afterPack.js)
 * switches off. Chromium's --remote-debugging-port is not covered by any fuse, so the suite starts
 * the app with it and connects to the page the way Playwright's own Electron support does once it
 * has the DevTools address. The main process cannot be evaluated this way; what it does is
 * observed through its log file, the proxy, and the stand-in for the system's link opener.
 */
export class DesktopApp {
  readonly location: DesktopAppLocation;
  /** Temporary folder that holds the app's whole profile and nothing else. */
  readonly root: string;
  readonly proxy: RefusingProxy;
  readonly #process: ChildProcess;
  readonly #output: string[] = [];
  readonly #openedFile: string | undefined;
  #exit: { code: number | null; signal: NodeJS.Signals | null } | undefined;
  #stopping = false;
  #browser: Browser | undefined;
  #context: BrowserContext | undefined;
  #page: Page | undefined;
  readonly #console: string[] = [];
  readonly #errors: string[] = [];
  readonly #external: string[] = [];
  readonly #leaks: string[] = [];
  #reported = { console: 0, errors: 0, leaks: 0 };

  private constructor(
    location: DesktopAppLocation,
    root: string,
    proxy: RefusingProxy,
    openedFile: string | undefined,
    command: { executable: string; args: string[]; env: NodeJS.ProcessEnv }
  ) {
    this.location = location;
    this.root = root;
    this.proxy = proxy;
    this.#openedFile = openedFile;
    const { executable, args, env } = command;
    this.#process = spawn(executable, args, {
      env,
      stdio: ["ignore", "pipe", "pipe"],
      // Its own process group on Linux and macOS, so stop() also ends the renderer and GPU helpers.
      detached: location.platform !== "win32",
    });
    for (const stream of [this.#process.stdout, this.#process.stderr]) {
      if (stream !== null) {
        createInterface({ input: stream }).on("line", line => {
          this.#output.push(line);
        });
      }
    }
    this.#process.on("exit", (code, signal) => {
      this.#exit = { code, signal };
    });
    this.#process.on("error", error => {
      this.#output.push(`Could not run ${executable}: ${error.message}`);
      this.#exit ??= { code: null, signal: null };
    });
  }

  /**
   * Starts the app in `location` with a fresh profile under a new temporary folder, and attaches
   * to its window. Nothing it does can reach the network: see the switches below. Should the start
   * fail, the app's output and log are kept in `keepIn`.
   */
  static async launch(
    location: DesktopAppLocation,
    chromium: BrowserType,
    keepIn: string
  ): Promise<DesktopApp> {
    const executable = executableIn(location);
    const root = mkdtempSync(join(tmpdir(), "maroni-desktop-smoke-"));
    const proxy = await RefusingProxy.start();
    const { env, args: profileArgs, openedFile } = isolatedEnvironment(location, root);
    const args = [
      // Port 0: Chromium picks a free port and prints the address on stderr.
      "--remote-debugging-port=0",
      // Every session's HTTP, HTTPS and WebSocket traffic, the updater's included, goes to the
      // refusing proxy. Chromium bypasses a proxy for loopback addresses unless told not to.
      `--proxy-server=${proxy.url}`,
      "--proxy-bypass-list=<-loopback>",
      // Should anything ignore the proxy, no host name resolves; the proxy itself is an address.
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
      ...profileArgs,
    ];
    const app = new DesktopApp(location, root, proxy, openedFile, { executable, args, env });
    try {
      await app.#attach(chromium);
    } catch (error) {
      await app.stop(keepIn);
      throw error;
    }
    return app;
  }

  async #attach(chromium: BrowserType): Promise<void> {
    const endpoint = await this.#devToolsEndpoint();
    const browser = await chromium.connectOverCDP(endpoint, { timeout: 30_000 });
    this.#browser = browser;
    const context = browser.contexts()[0];
    if (context === undefined) {
      throw new Error("The DevTools connection shows no browser context");
    }
    this.#context = context;
    this.#watch(context);
    const page =
      context.pages()[0] ??
      (await context.waitForEvent("page", { timeout: STARTUP_TIMEOUT_MS }).catch(() => {
        throw new Error(
          `The app opened no window within ${STARTUP_TIMEOUT_MS / 1000} s.\n${this.outputTail()}`
        );
      }));
    this.#page = page;
  }

  async #devToolsEndpoint(): Promise<string> {
    const pattern = /DevTools listening on (ws:\/\/\S+)/;
    const deadline = Date.now() + STARTUP_TIMEOUT_MS;
    for (;;) {
      const endpoint = this.#output.map(line => pattern.exec(line)?.[1]).find(Boolean);
      if (endpoint !== undefined) {
        return endpoint;
      }
      if (this.#exit !== undefined) {
        throw new Error(
          `The app exited during startup (${this.exitDescription()}).\n${this.outputTail()}`
        );
      }
      if (Date.now() > deadline) {
        throw new Error(
          `The app printed no DevTools address within ${STARTUP_TIMEOUT_MS / 1000} s.\n${this.outputTail()}`
        );
      }
      await sleep(100);
    }
  }

  #watch(context: BrowserContext): void {
    context.on("console", message => {
      this.#console.push(`[${message.type()}] ${message.text()}`);
    });
    context.on("weberror", webError => {
      const error = webError.error();
      this.#errors.push(`uncaught error in the page: ${error.stack ?? error.message}`);
    });
    context.on("page", page => {
      this.#watchPage(page);
    });
    for (const page of context.pages()) {
      this.#watchPage(page);
    }
    // The page's requests are only watched here, not routed: the proxy already refuses them, from
    // the very first one on, and routing would put Playwright's interception in front of the
    // app's own app:// protocol handler as well.
    context.on("request", request => {
      if (external(request)) {
        this.#external.push(`${request.method()} ${request.url()}`);
      }
    });
    // A response from anywhere but the app itself means a request got past the proxy.
    context.on("requestfinished", request => {
      if (external(request)) {
        this.#leaks.push(`${request.method()} ${request.url()}`);
      }
    });
  }

  #watchPage(page: Page): void {
    page.on("crash", () => {
      this.#errors.push(`the renderer of ${page.url()} crashed`);
    });
  }

  /** The app's window. */
  get page(): Page {
    if (this.#page === undefined) {
      throw new Error("The suite has not attached to the app's window");
    }
    return this.#page;
  }

  get context(): BrowserContext {
    if (this.#context === undefined) {
      throw new Error("The suite has not attached to the app");
    }
    return this.#context;
  }

  /**
   * What happened since the previous report, or since the suite attached: uncaught page errors,
   * crashed renderers, requests that got a response from outside the app and an exited main
   * process as problems, and the page's console output.
   */
  report(): { problems: string[]; console: string[] } {
    const since = this.#reported;
    this.#reported = {
      console: this.#console.length,
      errors: this.#errors.length,
      leaks: this.#leaks.length,
    };
    const problems = [
      ...this.#errors.slice(since.errors),
      ...this.#leaks.slice(since.leaks).map(request => `a request got a response: ${request}`),
    ];
    if (this.#exit !== undefined && !this.#stopping) {
      problems.push(`the main process exited (${this.exitDescription()})`);
    }
    return { problems, console: this.#console.slice(since.console) };
  }

  /** Requests the page made to anywhere but the app since the suite attached, in order. */
  externalRequests(): string[] {
    return [...this.#external];
  }

  /** Requests from the page that received a response from outside the app, in order. */
  leakedRequests(): string[] {
    return [...this.#leaks];
  }

  /**
   * The URLs the main process handed to the system's link opener, in order, or undefined on a
   * platform where the suite cannot stand in for it.
   */
  openedExternally(): string[] | undefined {
    if (this.#openedFile === undefined) {
      return undefined;
    }
    if (!existsSync(this.#openedFile)) {
      return [];
    }
    return readFileSync(this.#openedFile, "utf8").split("\n").filter(Boolean);
  }

  /** Every copy of the main process's log file under the temporary folder. */
  mainLogFiles(): string[] {
    return filesNamed(MAIN_LOG_NAME, this.root, 5);
  }

  /** The main process's log so far, or an empty string before it wrote one. */
  mainLog(): string {
    return this.mainLogFiles()
      .map(file => readFileSync(file, "utf8"))
      .join("\n");
  }

  /** The main process's standard output and error so far. */
  output(): string {
    return this.#output.join("\n");
  }

  outputTail(lines = 40): string {
    return `Last lines the app printed:\n${this.#output.slice(-lines).join("\n")}`;
  }

  exitDescription(): string {
    return this.#exit === undefined
      ? "still running"
      : `exit code ${String(this.#exit.code)}, signal ${String(this.#exit.signal)}`;
  }

  /**
   * Disconnects, ends the app and the proxy, keeps the app's output and main-process log in
   * `keepIn`, and deletes the temporary profile.
   */
  async stop(keepIn?: string): Promise<void> {
    this.#stopping = true;
    await this.#browser?.close().catch(() => {});
    const pid = this.#process.pid;
    if (pid !== undefined) {
      if (!this.#hasExited()) {
        this.#kill(pid, "SIGTERM");
        const deadline = Date.now() + 10_000;
        while (!this.#hasExited() && Date.now() < deadline) {
          await sleep(100);
        }
      }
      // Ends a main process that did not quit and any helper process that outlived it.
      this.#kill(pid, "SIGKILL");
    }
    await this.proxy.close();
    if (keepIn !== undefined) {
      mkdirSync(keepIn, { recursive: true });
      writeFileSync(join(keepIn, "app-output.log"), this.output());
      for (const [index, file] of this.mainLogFiles().entries()) {
        cpSync(file, join(keepIn, index === 0 ? MAIN_LOG_NAME : `${index}-${MAIN_LOG_NAME}`));
      }
    }
    rmSync(this.root, { recursive: true, force: true, maxRetries: 3 });
  }

  // A method rather than a field comparison, which TypeScript would narrow across the awaits
  // during which the exit handler sets the field.
  #hasExited(): boolean {
    return this.#exit !== undefined;
  }

  #kill(pid: number, signal: NodeJS.Signals): void {
    try {
      if (this.location.platform === "win32") {
        spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"]);
      } else {
        process.kill(-pid, signal);
      }
    } catch {
      // The process group is already gone.
    }
  }
}

/**
 * Environment and switches that keep everything the app stores inside `root`, so a run never
 * reads or writes a real profile and two runs never share one.
 */
const isolatedEnvironment = (
  { platform }: DesktopAppLocation,
  root: string
): { env: NodeJS.ProcessEnv; args: string[]; openedFile: string | undefined } => {
  const env: NodeJS.ProcessEnv = { ...process.env, ELECTRON_ENABLE_LOGGING: "1" };
  // Switched off by the app's fuses anyway; removed so a runner's settings cannot matter.
  delete env["NODE_OPTIONS"];
  delete env["ELECTRON_RUN_AS_NODE"];
  if (platform !== "linux") {
    // Untested so far: Windows and macOS do not take the data folder from the environment.
    return { env, args: [`--user-data-dir=${join(root, "profile")}`], openedFile: undefined };
  }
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
