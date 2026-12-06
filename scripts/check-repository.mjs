import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = file => readFileSync(resolve(root, file), "utf8");
const json = file => JSON.parse(read(file));
const git = (...args) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }).trimEnd();

function checkFrameAncestors() {
  const config = json("apps/embed-iframe-mainnet/vercel.json");
  const permissions = json("apps/embed-iframe/src/mainnet-client-permissions.json");
  const headers = config.headers
    .filter(rule => rule.source === "/(.*)")
    .flatMap(rule => rule.headers)
    .filter(header => header.key.toLowerCase() === "content-security-policy");
  assert.equal(headers.length, 1, "Expected one mainnet CSP covering every path");
  const directives = headers[0].value.split(";").map(directive => directive.trim().split(/\s+/));
  const [name, ...ancestors] = directives.find(([name]) => name === "frame-ancestors") ?? [];
  assert.equal(name, "frame-ancestors", "Mainnet CSP is missing frame-ancestors");
  for (const { origins } of Object.values(permissions)) {
    for (const origin of origins) {
      assert(ancestors.includes(origin), `Mainnet CSP frame-ancestors is missing ${origin}`);
    }
  }
}

async function checkDesktopWindow() {
  const file = "apps/desktop/public/electron.js";
  const require = createRequire(import.meta.url);
  const noop = () => {};
  const webRequest = { onHeadersReceived: noop, onBeforeRequest: noop };
  const session = {
    webRequest,
    setDevicePermissionHandler: noop,
    setPermissionCheckHandler: noop,
    setPermissionRequestHandler: noop,
  };
  for (const isPackaged of [false, true]) {
    const windows = [];
    let startup;
    const modules = {
      electron: {
        app: {
          isPackaged,
          getPath: () => "/unused",
          isDefaultProtocolClient: () => true,
          requestSingleInstanceLock: () => true,
          whenReady: () => ({
            then: ready => {
              startup = Promise.resolve().then(ready);
              return startup;
            },
          }),
          on: noop,
        },
        BrowserWindow: class {
          webContents = { session, setWindowOpenHandler: noop };
          loadURL = noop;
          on = noop;
          once = noop;
          constructor(options) {
            windows.push(options);
          }
        },
        ipcMain: { handle: noop, on: noop },
        protocol: { handle: noop, registerSchemesAsPrivileged: noop },
      },
      "electron-updater": { autoUpdater: { checkForUpdatesAndNotify: noop, on: noop } },
      "electron-log": { transports: { file: {} }, error: noop },
      fs: { existsSync: () => false },
      level: {},
      path: require("node:path"),
      process: require("node:process"),
      url: require("node:url"),
    };
    runInNewContext(
      read(file),
      {
        __dirname: resolve(root, "apps/desktop/public"),
        require: name => {
          assert(Object.hasOwn(modules, name), `Unexpected Electron dependency: ${name}`);
          return modules[name];
        },
      },
      { filename: file, timeout: 1000 }
    );
    assert(startup, "Expected desktop startup to wait for Electron");
    await startup;
    assert.equal(windows.length, 1, "Expected startup to create one window");
    assert.equal(
      windows[0].webPreferences?.devTools,
      false,
      `DevTools must default to false in the ${isPackaged ? "packaged" : "development"} window`
    );
  }
}

function nodeSelectorFromFile(file) {
  const contents = read(file).trim();
  let manifest;
  try {
    manifest = JSON.parse(contents);
  } catch {
    return contents.match(/^(?:node(?:js)?\s+)?v?([^\s]+)$/m)?.[1] ?? contents;
  }
  return typeof manifest === "object" ? manifest?.volta?.node ?? manifest?.engines?.node : contents;
}

const compareVersions = ([a, b, c], [x, y, z]) => a - x || b - y || c - z;

function versionRange(selector) {
  const interval = /^>=\s*(\d+(?:\.\d+){0,2})(?:\s+<\s*(\d+(?:\.\d+){0,2}))?$/.exec(selector);
  if (interval) {
    const tuple = value => [...value.split(".").map(Number), 0, 0].slice(0, 3);
    const minimum = tuple(interval[1]);
    const upper = interval[2] && tuple(interval[2]);
    if (!upper || compareVersions(minimum, upper) < 0) return { minimum, upper };
    return undefined;
  }
  const fixed = /^v?(\d+)(?:\.(?:(\d+)(?:\.(?:(\d+)|x))?|x))?$/i.exec(selector);
  if (!fixed) return undefined;
  const [, majorText, minorText, patchText] = fixed;
  const minimum = [majorText, minorText ?? "0", patchText ?? "0"].map(Number);
  const [major, minor, patch] = minimum;
  const upper = patchText !== undefined
    ? [major, minor, patch + 1]
    : minorText !== undefined
      ? [major, minor + 1, 0]
      : [major + 1, 0, 0];
  return { minimum, upper };
}

const containsRange = (outer, inner) =>
  inner &&
  compareVersions(inner.minimum, outer.minimum) >= 0 &&
  (!outer.upper || (inner.upper && compareVersions(inner.upper, outer.upper) <= 0));

function checkToolVersions() {
  const { engines, packageManager } = json("package.json");
  const [, pnpm] = /^pnpm@(\d+\.\d+\.\d+)(?:\+\S+)?$/.exec(packageManager) ?? [];
  assert(pnpm, "Expected packageManager to pin an exact pnpm version");
  const nodeRange = versionRange(engines.node);
  const pnpmRange = versionRange(engines.pnpm);
  assert(nodeRange, `Unsupported Node engine range: ${engines.node}`);
  assert(pnpmRange, `Unsupported pnpm engine range: ${engines.pnpm}`);
  assert(
    containsRange(pnpmRange, versionRange(pnpm)),
    "packageManager does not satisfy engines.pnpm"
  );
  for (const dir of ["apps", "packages"]) {
    for (const entry of readdirSync(resolve(root, dir), { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const file = `${dir}/${entry.name}/package.json`;
      let local;
      try {
        local = json(file).packageManager;
      } catch (error) {
        if (error.code === "ENOENT") continue;
        throw error;
      }
      if (local) assert.equal(local, packageManager, `${file}: packageManager must match the root`);
    }
  }
  const path = ".github/workflows";
  let nodeSteps = 0;
  let pnpmSteps = 0;
  for (const file of readdirSync(resolve(root, path)).filter(file => /\.ya?ml$/.test(file))) {
    const workflow = read(`${path}/${file}`);
    const steps = workflow.split(/^\s*- (?:name|uses|run):/m).slice(1);
    for (const step of steps) {
      if (/actions\/setup-node@/.test(step)) {
        nodeSteps++;
        const input = name => {
          const value = step.match(new RegExp(`^[ \\t]*${name}:[ \\t]*([^\\r\\n#]+)`, "m"))?.[1];
          return value?.trim().replace(/^["']|["']$/g, "");
        };
        const versionFile = input("node-version-file");
        const selector = input("node-version") || (versionFile && nodeSelectorFromFile(versionFile));
        const matches = selector?.split("||")
          .every(part => containsRange(nodeRange, versionRange(part.trim())));
        assert(
          matches,
          `${file}: setup-node must select a version supported by engines.node`
        );
      }
      if (/pnpm\/action-setup@/.test(step)) {
        pnpmSteps++;
        const override = step.match(/^\s*version:[ \t]*([^\r\n#]*)/m)?.[1];
        if (override !== undefined) {
          assert.equal(
            override.trim().replace(/^["']|["']$/g, ""),
            pnpm,
            `${file}: pnpm/action-setup must match the root packageManager pin`
          );
        }
      }
    }
  }
  assert(nodeSteps && pnpmSteps, "Expected workflows to set up Node and pnpm");
}

const todo = /^\s*(?:TODO|FIXME)\b/i;
const task = /(?:\b[A-Z][A-Z0-9]+-\d+\b|(?:^|\s|\()#\d+\b|https:\/\/(?:github\.com\/[^/\s]+\/[^/\s]+\/(?:issues|pull)\/\d+\b|linear\.app\/[^/\s]+\/issue\/|app\.asana\.com\/0\/\d+\/\d+\b))/;
const quoted = /"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|`(?:\\.|[^`\\])*`/;
const markupComment = /<!--(?<markup>[\s\S]*?)-->/g;
const blockComment = /\/\*(?<block>[\s\S]*?)\*\//;
const lineComments = /(?<lineRun>\/\/[^\r\n]*(?:\r?\n[ \t]*\/\/[^\r\n]*)*|^[ \t]*#[^\r\n]*(?:\r?\n[ \t]*#[^\r\n]*)*)/;
const sourceComments = new RegExp(
  [quoted, markupComment, blockComment, lineComments].map(pattern => pattern.source).join("|"),
  "gm"
);
const todoSource = /(?:^|\/)Dockerfile(?:\.[^/]+)?$|\.(?:[cm]?[jt]sx?|mdx?|feature|ya?ml|sh|css|scss|gradle|kt|swift|m|mm|h|conf|hjson|html|xml)$/;

function* unlinkedTodoLines(file) {
  const text = read(file);
  const pattern = /\.(?:html|xml)$/.test(file) ? markupComment : sourceComments;
  let offset = 0;
  let line = 1;
  for (const match of text.matchAll(pattern)) {
    const { markup, block, lineRun } = match.groups;
    const body = markup ?? block ?? lineRun;
    if (body === undefined) continue;
    const prefix = lineRun !== undefined ? /^[ \t]*(?:\/\/|#)/ : /^[ \t]*\*+/;
    const lines = body
      .split(/\r?\n/)
      .map(value => (markup !== undefined ? value : value.replace(prefix, "")));
    line += text.slice(offset, match.index).split("\n").length - 1;
    offset = match.index;
    let pendingTodo;
    for (const [index, value] of lines.entries()) {
      if (todo.test(value)) {
        if (pendingTodo !== undefined) yield pendingTodo;
        pendingTodo = task.test(value.replace(todo, "")) ? undefined : line + index;
      } else if (pendingTodo !== undefined && task.test(value)) {
        pendingTodo = undefined;
      }
    }
    if (pendingTodo !== undefined) yield pendingTodo;
  }
}

function checkTodoReferences() {
  const ref = process.env.TODO_BASE || "origin/main";
  const base = git("merge-base", ref, "HEAD");
  const baselineDiff = git(
    "diff", "--diff-filter=AMR", "--no-ext-diff", "--find-renames", "--unified=0", "--no-color",
    base, "--", ":!pnpm-lock.yaml"
  );
  const addedLines = new Map();
  let added;
  let line = 0;
  for (const entry of baselineDiff.split("\n")) {
    if (entry.startsWith("+++ b/")) {
      const file = entry.slice(6).trimEnd();
      added = undefined;
      if (todoSource.test(file)) {
        added = new Set();
        addedLines.set(file, added);
      }
    } else if (entry.startsWith("@@")) {
      line = Number(entry.match(/ \+(\d+)/)?.[1]);
    } else if (entry.startsWith("+")) {
      added?.add(line);
      line++;
    }
  }
  const problems = [];
  for (const [file, added] of addedLines) {
    for (const line of unlinkedTodoLines(file)) {
      if (added.has(line)) problems.push(`${file}:${line}`);
    }
  }
  if (!process.env.CI) {
    for (const file of git("ls-files", "--others", "--exclude-standard", "-z").split("\0")) {
      if (!todoSource.test(file)) continue;
      for (const line of unlinkedTodoLines(file)) problems.push(`${file}:${line}`);
    }
  }
  assert.equal(problems.length, 0, `Link new TODO/FIXME comments to a task:\n${problems.join("\n")}`);
}

for (const [name, check] of [
  ["Mainnet iframe origins", checkFrameAncestors],
  ["Desktop DevTools default", checkDesktopWindow],
  ["Node and pnpm versions", checkToolVersions],
  ["New TODO/FIXME task references", checkTodoReferences],
]) {
  try {
    await check();
    console.log(`PASS ${name}`);
  } catch (error) {
    process.exitCode = 1;
    console.error(`FAIL ${name}: ${error.message}`);
  }
}
