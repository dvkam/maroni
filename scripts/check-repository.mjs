import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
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
  const allowedOrigins = new Set(Object.values(permissions).flatMap(({ origins }) => origins));
  const missingOrigins = allowedOrigins.difference(new Set(ancestors));
  assert.equal(
    missingOrigins.size,
    0,
    `Mainnet CSP frame-ancestors is missing ${[...missingOrigins].join(", ")}`
  );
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
  // A handler reached by a refused sender would touch one of these.
  const forbidden = name => () => assert.fail(`${name} ran for a refused IPC sender`);
  for (const isPackaged of [false, true]) {
    const windows = [];
    let startup;
    // Registrations on Electron's ipcMain are "direct"; the guard gets its own recording ipcMain,
    // whatever way electron.js passes or reaches it.
    const registrations = [];
    const warnings = [];
    const recordingIpcMain = route => ({
      handle: (channel, listener) =>
        registrations.push({ route, method: "handle", channel, listener }),
      on: (channel, listener) => registrations.push({ route, method: "on", channel, listener }),
    });
    const modules = {
      electron: {
        app: {
          isPackaged,
          getPath: () => "/unused",
          isDefaultProtocolClient: () => true,
          requestSingleInstanceLock: () => true,
          setAppUserModelId: noop,
          whenReady: () => ({
            then: ready => {
              startup = Promise.resolve().then(ready);
              return startup;
            },
          }),
          on: noop,
        },
        BrowserWindow: class {
          webContents = { session, setWindowOpenHandler: noop, on: noop };
          loadURL = noop;
          on = noop;
          once = noop;
          constructor(options) {
            windows.push(options);
          }
        },
        clipboard: {
          writeText: forbidden("clipboard.writeText"),
          clear: forbidden("clipboard.clear"),
        },
        ipcMain: recordingIpcMain("direct"),
        powerMonitor: { on: noop },
        protocol: { handle: noop, registerSchemesAsPrivileged: noop },
      },
      "electron-updater": {
        autoUpdater: {
          checkForUpdates: noop,
          checkForUpdatesAndNotify: noop,
          on: noop,
          quitAndInstall: forbidden("autoUpdater.quitAndInstall"),
        },
      },
      "electron-log": {
        transports: { file: {} },
        error: noop,
        warn: message => warnings.push(String(message)),
      },
      child_process: { execFile: noop },
      fs: { existsSync: () => false, rmSync: noop },
      path: require("node:path"),
      process: require("node:process"),
      url: require("node:url"),
    };
    runInNewContext(
      read(file),
      {
        __dirname: resolve(root, "apps/desktop/public"),
        require: name => {
          if (/^\.\/[\w-]+$/.test(name)) {
            // Electron-free helper modules shipped next to electron.js are loaded for real.
            const helper = require(resolve(root, "apps/desktop/public", `${name}.js`));
            if (name !== "./ipcGuard") {
              return helper;
            }
            return {
              ...helper,
              createIpcGuard: options =>
                helper.createIpcGuard({ ...options, ipcMain: recordingIpcMain("guard") }),
            };
          }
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

    const direct = registrations.filter(({ route }) => route === "direct");
    assert.deepEqual(
      direct.map(({ method, channel }) => `ipcMain.${method}("${channel}")`),
      [],
      "Register every IPC channel in apps/desktop/public/electron.js through the IPC guard"
    );
    assert(registrations.length > 0, "Expected electron.js to register its IPC channels");
    const channels = registrations.map(({ channel }) => channel);
    assert.equal(new Set(channels).size, channels.length, "An IPC channel is registered twice");
    // A frame that has gone away is never trusted, so no handler may run for it.
    const refusedEvent = { sender: { send: forbidden("event.sender.send") }, senderFrame: null };
    for (const { method, channel, listener } of registrations) {
      if (method === "handle") {
        await assert.rejects(
          Promise.resolve(listener(refusedEvent, "text")),
          `IPC channel ${channel} must reject a refused sender`
        );
      } else {
        listener(refusedEvent, "text");
      }
      // The smoke test of the packaged app (apps/desktop-smoke) finds refusals by this log line.
      assert(
        warnings.some(warning => warning.startsWith(`Refused an IPC message on ${channel} `)),
        `IPC channel ${channel} must log a refused sender`
      );
    }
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
  return typeof manifest === "object"
    ? (manifest?.volta?.node ?? manifest?.engines?.node)
    : contents;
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
  const upper =
    patchText !== undefined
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
        const rawSelector =
          input("node-version") || (versionFile && nodeSelectorFromFile(versionFile));
        let selectors = rawSelector ? rawSelector.split("||").map(part => part.trim()) : [];
        const matrixMatch = rawSelector?.match(/^\$\{\{\s*matrix\.([A-Za-z0-9_-]+)\s*\}\}$/);
        if (matrixMatch) {
          const matrixKey = matrixMatch[1];
          const arrayMatch = workflow.match(
            new RegExp(`^[ \\t]*${matrixKey}:[ \\t]*\\[([^\\]]+)\\]`, "m")
          );
          selectors = arrayMatch
            ? arrayMatch[1]
                .split(",")
                .map(part => part.trim().replace(/^["']|["']$/g, ""))
                .filter(Boolean)
            : [];
        }
        const matches =
          selectors.length > 0 &&
          selectors.every(part => containsRange(nodeRange, versionRange(part)));
        assert(matches, `${file}: setup-node must select a version supported by engines.node`);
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

// A tag or branch can be moved to new code by whoever controls the action; a commit SHA cannot.
// Dependabot's github-actions entry keeps the pins and their version comments current.
function checkWorkflowPins() {
  const path = ".github/workflows";
  const pinned = /^(?:[\w.-]+\/[\w.\/-]+@[0-9a-f]{40}|docker:\/\/[^\s@]+@sha256:[0-9a-f]{64})$/;
  const problems = [];
  for (const file of readdirSync(resolve(root, path)).filter(file => /\.ya?ml$/.test(file))) {
    for (const [index, line] of read(`${path}/${file}`).split(/\r?\n/).entries()) {
      const where = `${file}:${index + 1}`;
      const uses = /^[\s-]*uses:\s*["']?([^\s"'#]+)/.exec(line)?.[1];
      if (uses && !uses.startsWith("./") && !pinned.test(uses)) {
        problems.push(`${where}: ${uses} is not pinned to a full commit SHA`);
      }
      if (/^\s*permissions:\s*["']?write-all\b/.test(line)) {
        problems.push(`${where}: permissions: write-all; grant only the scopes the job uses`);
      }
    }
  }
  assert.equal(
    problems.length,
    0,
    `Workflow supply-chain rules (${problems.length}):\n${problems.join("\n")}`
  );
}

const todo = /^\s*(?:TODO|FIXME)\b/i;
const task =
  /(?:\b[A-Z][A-Z0-9]+-\d+\b|(?:^|\s|\()#\d+\b|https:\/\/(?:github\.com\/[^/\s]+\/[^/\s]+\/(?:issues|pull)\/\d+\b|linear\.app\/[^/\s]+\/issue\/|app\.asana\.com\/0\/\d+\/\d+\b))/;
const quoted = /"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'/;
const markupComment = /<!--(?<markup>[\s\S]*?)-->/g;
const blockComment = /\/\*(?<block>[\s\S]*?)\*\//;
const hashComments = /(?<hashRun>^[ \t]*#[^\r\n]*(?:\r?\n[ \t]*#[^\r\n]*)*)/;
const slashLineComments = /(?<slashRun>\/\/[^\r\n]*(?:\r?\n[ \t]*\/\/[^\r\n]*)*)/;
const otherComments = new RegExp(
  [quoted, markupComment, blockComment, slashLineComments, hashComments]
    .map(pattern => pattern.source)
    .join("|"),
  "gm"
);
const jsLikeSource = /\.[cm]?[jt]sx?$/;
const todoSource =
  /(?:^|\/)Dockerfile(?:\.[^/]+)?$|\.(?:[cm]?[jt]sx?|mdx?|feature|ya?ml|sh|css|scss|gradle|kt|swift|m|mm|h|conf|hjson|html|xml)$/;

const regexPrevKeywords = new Set([
  "return",
  "case",
  "throw",
  "in",
  "instanceof",
  "typeof",
  "void",
  "delete",
  "new",
  "yield",
  "await",
  "of",
]);

function* scanJsComments(text, jsx) {
  let i = 0;
  let line = 1;
  let canStartRegex = true;
  const templateBraceDepths = [];
  let lineRunStart = 0;
  let lineRunLines = [];

  const flushLineRun = () => {
    if (lineRunLines.length === 0) return null;
    const entry = { line: lineRunStart, lines: lineRunLines };
    lineRunLines = [];
    return entry;
  };

  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1];

    if (ch === "\n") {
      line++;
      i++;
      continue;
    }
    if (ch === " " || ch === "\t" || ch === "\r") {
      i++;
      continue;
    }

    if (ch === "/" && next === "/") {
      const startLine = line;
      i += 2;
      const bodyStart = i;
      while (i < text.length && text[i] !== "\n" && text[i] !== "\r") i++;
      const body = text.slice(bodyStart, i);
      if (lineRunLines.length > 0 && startLine === lineRunStart + lineRunLines.length) {
        lineRunLines.push(body);
      } else {
        const flushed = flushLineRun();
        if (flushed) yield flushed;
        lineRunStart = startLine;
        lineRunLines = [body];
      }
      continue;
    }

    const flushed = flushLineRun();
    if (flushed) yield flushed;

    if (ch === "/" && next === "*") {
      const startLine = line;
      i += 2;
      const bodyStart = i;
      while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) {
        if (text[i] === "\n") line++;
        i++;
      }
      const body = text.slice(bodyStart, i);
      i += 2;
      yield {
        line: startLine,
        lines: body.split(/\r?\n/).map(value => value.replace(/^[ \t]*\*+/, "")),
      };
      continue;
    }

    if (ch === '"' || ch === "'") {
      i++;
      while (i < text.length && text[i] !== ch && text[i] !== "\n") {
        if (text[i] === "\\") i++;
        i++;
      }
      if (i < text.length && text[i] === ch) i++;
      canStartRegex = false;
      continue;
    }

    if (
      ch === "`" ||
      (ch === "}" &&
        templateBraceDepths.length > 0 &&
        templateBraceDepths[templateBraceDepths.length - 1] === 0)
    ) {
      if (ch === "}") templateBraceDepths.pop();
      i++;
      while (i < text.length) {
        if (text[i] === "\\") {
          if (text[i + 1] === "\n") line++;
          i += 2;
          continue;
        }
        if (text[i] === "`") {
          i++;
          canStartRegex = false;
          break;
        }
        if (text[i] === "$" && text[i + 1] === "{") {
          i += 2;
          templateBraceDepths.push(0);
          canStartRegex = true;
          break;
        }
        if (text[i] === "\n") line++;
        i++;
      }
      continue;
    }

    if (jsx && ch === "<" && next === "/") {
      const closingTag = /^<\/(?:[A-Za-z_$][\w$.:\-]*[ \t]*)?>/.exec(text.slice(i));
      if (closingTag) {
        i += closingTag[0].length;
        canStartRegex = false;
        continue;
      }
    }
    if (jsx && ch === "/" && next === ">" && !canStartRegex) {
      i += 2;
      continue;
    }

    if (ch === "/" && canStartRegex) {
      i++;
      let inClass = false;
      while (i < text.length && text[i] !== "\n") {
        if (text[i] === "\\") {
          i += 2;
          continue;
        }
        if (text[i] === "[") inClass = true;
        else if (text[i] === "]") inClass = false;
        else if (text[i] === "/" && !inClass) {
          i++;
          break;
        }
        i++;
      }
      while (i < text.length && /[a-z]/i.test(text[i])) i++;
      canStartRegex = false;
      continue;
    }

    if (ch === "{" && templateBraceDepths.length > 0) {
      templateBraceDepths[templateBraceDepths.length - 1]++;
      canStartRegex = true;
      i++;
      continue;
    }
    if (ch === "}" && templateBraceDepths.length > 0) {
      templateBraceDepths[templateBraceDepths.length - 1]--;
      canStartRegex = false;
      i++;
      continue;
    }

    if (/[A-Za-z_$]/.test(ch)) {
      const start = i;
      while (i < text.length && /[A-Za-z0-9_$]/.test(text[i])) i++;
      canStartRegex = regexPrevKeywords.has(text.slice(start, i));
      continue;
    }

    if (/[0-9]/.test(ch)) {
      while (i < text.length && /[0-9a-zA-Z._]/.test(text[i])) i++;
      canStartRegex = false;
      continue;
    }

    if ((ch === "+" || ch === "-") && next === ch) {
      i += 2;
      continue;
    }

    canStartRegex = !/[)\]]/.test(ch);
    i++;
  }

  const tail = flushLineRun();
  if (tail) yield tail;
}

function* unlinkedFromBlock(startLine, lines) {
  let hasLeadingTask = false;
  let pendingTodo;
  for (const [index, value] of lines.entries()) {
    if (todo.test(value)) {
      if (pendingTodo !== undefined) yield pendingTodo;
      pendingTodo =
        hasLeadingTask || task.test(value.replace(todo, "")) ? undefined : startLine + index;
      hasLeadingTask = false;
    } else if (task.test(value)) {
      if (pendingTodo !== undefined) {
        pendingTodo = undefined;
      } else {
        hasLeadingTask = true;
      }
    }
  }
  if (pendingTodo !== undefined) yield pendingTodo;
}

function* unlinkedTodoLines(file) {
  const text = read(file);
  if (jsLikeSource.test(file)) {
    for (const block of scanJsComments(text, /\.[jt]sx$/.test(file))) {
      yield* unlinkedFromBlock(block.line, block.lines);
    }
    return;
  }
  const pattern = /\.(?:html|xml|mdx?)$/.test(file) ? markupComment : otherComments;
  let offset = 0;
  let line = 1;
  for (const match of text.matchAll(pattern)) {
    const { markup, block, hashRun, slashRun } = match.groups;
    const lineRun = hashRun ?? slashRun;
    const body = markup ?? block ?? lineRun;
    if (body === undefined) continue;
    const prefix = lineRun !== undefined ? /^[ \t]*(?:\/\/|#)/ : /^[ \t]*\*+/;
    const lines = body
      .split(/\r?\n/)
      .map(value => (markup !== undefined ? value : value.replace(prefix, "")));
    line += text.slice(offset, match.index).split("\n").length - 1;
    offset = match.index;
    yield* unlinkedFromBlock(line, lines);
  }
}

function checkTodoReferences() {
  const ref = process.env.TODO_BASE || "origin/main";
  const base = git("merge-base", ref, "HEAD");
  const baselineDiff = git(
    "diff",
    "--diff-filter=AMR",
    "--no-ext-diff",
    "--find-renames",
    "--unified=0",
    "--no-color",
    base,
    "--",
    ":!pnpm-lock.yaml"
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
  assert.equal(
    problems.length,
    0,
    `Link new TODO/FIXME comments to a task:\n${problems.join("\n")}`
  );
}

// Blanks out comments, the contents of string literals and the literal parts of template
// literals, keeping every position and line break, so that code can be searched without
// matching text. The expressions inside `${...}` stay, because they are code.
function maskJsText(text) {
  const out = text.split("");
  const blank = (from, to) => {
    for (let index = from; index < to; index++) {
      if (out[index] !== "\n" && out[index] !== "\r") out[index] = " ";
    }
  };
  let i = 0;
  let canStartRegex = true;
  const templateBraceDepths = [];
  // From just after a backtick or the `}` closing an expression to the next `${` or backtick.
  const readTemplate = () => {
    const start = i;
    while (i < text.length) {
      if (text[i] === "\\") {
        i += 2;
      } else if (text[i] === "`") {
        blank(start, i);
        i++;
        canStartRegex = false;
        return;
      } else if (text[i] === "$" && text[i + 1] === "{") {
        blank(start, i);
        i += 2;
        templateBraceDepths.push(0);
        canStartRegex = true;
        return;
      } else {
        i++;
      }
    }
    blank(start, i);
  };

  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1];
    if (/\s/.test(ch)) {
      i++;
    } else if (ch === "/" && next === "/") {
      const start = i;
      while (i < text.length && text[i] !== "\n") i++;
      blank(start, i);
    } else if (ch === "/" && next === "*") {
      const start = i;
      const end = text.indexOf("*/", i + 2);
      i = end === -1 ? text.length : end + 2;
      blank(start, i);
    } else if (ch === '"' || ch === "'") {
      const start = ++i;
      while (i < text.length && text[i] !== ch && text[i] !== "\n") {
        if (text[i] === "\\") i++;
        i++;
      }
      blank(start, i);
      if (text[i] === ch) i++;
      canStartRegex = false;
    } else if (ch === "`") {
      i++;
      readTemplate();
    } else if (ch === "}" && templateBraceDepths.at(-1) === 0) {
      templateBraceDepths.pop();
      i++;
      readTemplate();
    } else if (ch === "/" && canStartRegex) {
      const start = ++i;
      let inClass = false;
      while (i < text.length && text[i] !== "\n") {
        if (text[i] === "\\") {
          i += 2;
          continue;
        }
        if (text[i] === "[") inClass = true;
        else if (text[i] === "]") inClass = false;
        else if (text[i] === "/" && !inClass) break;
        i++;
      }
      blank(start, i);
      i++;
      while (i < text.length && /[a-z]/i.test(text[i])) i++;
      canStartRegex = false;
    } else if (/[A-Za-z_$]/.test(ch)) {
      const start = i;
      while (i < text.length && /[\w$]/.test(text[i])) i++;
      canStartRegex = regexPrevKeywords.has(text.slice(start, i));
    } else if (/[0-9]/.test(ch)) {
      while (i < text.length && /[\w.]/.test(text[i])) i++;
      canStartRegex = false;
    } else {
      if (templateBraceDepths.length > 0 && (ch === "{" || ch === "}")) {
        templateBraceDepths[templateBraceDepths.length - 1] += ch === "{" ? 1 : -1;
      }
      canStartRegex = !/[)\]]/.test(ch);
      i++;
    }
  }
  return out.join("");
}

// The calls whose arguments end up somewhere a person or another program can read later: the
// console (a phone's system log, the browser console), the apps' logger (`getLogger()`, whose
// errors go to the error log shown under "Error logs"), and electron-log in the desktop main
// process (a file in the user data folder).
const logCall =
  /(?<![\w$.])(?:console\.(?:log|info|warn|error|debug|trace|dir|dirxml|table|group|groupCollapsed|assert)|getLogger\(\s*\)\s*\.\s*(?:debug|info|warn|error|trackEvent|trackView)|log\.(?:log|info|warn|error|verbose|debug|silly))\s*(?:\?\.\s*)?\(/g;
// Names this code base gives seed phrases, secret and private keys, passwords, the key of the
// web client's stored state (the "nonce"), sign-in tokens, WalletConnect keys, and objects that
// hold them (credentials, form values, the Redux state). A name matches when it contains one.
const secretName =
  /mnemonic|seed_?phrase|seed_?words|secret|private_?key|priv_?key|password|passphrase|nonce|id_?token|access_?token|refresh_?token|sym_?key|b64_?params|credentials|form_?values|getstate/i;
const secretWord = /^(?:seed|sk|pwd)$/i;
const allowance = /secret-log-ok:(.*)/;

/**
 * Names in the arguments of a log call that look like secrets, as `{ line, message }`.
 *
 * It reads names only: a secret under another name (`url`, `event`, `error`, `params`, a
 * renamed variable) or one that reaches a log through a helper function is not found, and
 * neither is a log call made through another object than the ones in `logCall`. A line can
 * allow its names with `secret-log-ok: <reason>` in a comment on that line.
 */
function secretLogProblems(text) {
  const masked = maskJsText(text);
  const lines = text.split("\n");
  const lineOf = index => masked.slice(0, index).split("\n").length;
  const problems = [];
  const seen = new Set();
  for (const call of masked.matchAll(logCall)) {
    let depth = 1;
    let end = call.index + call[0].length;
    while (end < masked.length && depth > 0) {
      if (masked[end] === "(") depth++;
      else if (masked[end] === ")") depth--;
      end++;
    }
    const argsStart = call.index + call[0].length;
    for (const name of masked.slice(argsStart, end - 1).matchAll(/(?<![\w$])[A-Za-z_$][\w$]*/g)) {
      if (!secretName.test(name[0]) && !secretWord.test(name[0])) continue;
      const line = lineOf(argsStart + name.index);
      const key = `${line}:${name[0]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const allowed = allowance.exec(lines[line - 1] ?? "");
      const reason = allowed?.[1].replace(/\*\/|-->/g, "").trim();
      if (allowed && reason) continue;
      problems.push({
        line,
        message: allowed
          ? "secret-log-ok needs a reason"
          : `${name[0]} is passed to a log call; log that it happened, not the value`,
      });
    }
  }
  return problems;
}

// What runs in a user's hands: the apps and the packages they are built from, without tests,
// test helpers, end-to-end and smoke suites, Storybook, and the scripts and configuration that
// only run in development or CI.
const shippedSource = /^(?:apps|packages)\/.+\.(?:[cm]?[jt]sx?|html)$/;
const notShipped = [
  /^apps\/[^/]+-(?:e2e|smoke)\//,
  /^packages\/test-utils\//,
  /(?:^|\/)(?:scripts|mocks|test|browser|\.storybook)\//,
  /\.(?:test|spec|pw|stories)\.[^/]+$/,
  /(?:^|\/)(?:setupTests|testUtils|testFixtures)[^/]*$/,
  /(?:^|\/)[^/]*(?:[.-]config|electron-builder)[^/]*\.[cm]?[jt]s$/,
];

function checkSecretLogging() {
  // Snippets with a known outcome, checked first, so the parsing cannot drift into missing a
  // secret or into flagging text and comments.
  const samples = [
    ['console.log("mnemonic", mnemonic);', ["1: mnemonic"]],
    ['console.log("mnemonic");', []],
    [
      "console.error(`Invalid key ${account.secretKey} for ${account.address.pkh}`);",
      ["1: secretKey"],
    ],
    ["console.warn(`The secret key did not fit`, error.name);", []],
    ['getLogger().error("Import failed", { password });', ["1: password"]],
    ['getLogger().trackEvent?.("login", { idToken: result.idToken });', ["1: idToken"]],
    [
      'log.error("Migration failed", storage["persist:accounts"], seedPhrases);',
      ["1: seedPhrases"],
    ],
    ['log.info("Backup created at:", backupPath);', []],
    ['console.info(\n  "restored",\n  secretKeys.length\n);', ["3: secretKeys"]],
    ["console.log(store.getState().accounts);", ["1: getState"]],
    ["console.debug({ ...allFormValues });", ["1: allFormValues"]],
    ['console.log("Deep link received:", url);', []],
    ["// console.log(mnemonic);", []],
    ['const message = "console.log(password)";', []],
    ["const pattern = /console.log(password)/;", []],
    ['console.log("mnemonic", mnemonic); // secret-log-ok: public fixture shown by the demo', []],
    ['console.log("mnemonic", mnemonic); // secret-log-ok:', ["1: secret-log-ok needs a reason"]],
    ['console.warn("Decimals cannot be negative");', []],
  ];
  const misread = samples.flatMap(([source, expected]) => {
    const found = secretLogProblems(source).map(({ line, message }) =>
      message.startsWith("secret-log-ok")
        ? `${line}: ${message}`
        : `${line}: ${message.split(" ")[0]}`
    );
    return JSON.stringify(found) === JSON.stringify(expected)
      ? []
      : [
          `${JSON.stringify(source)}: expected ${JSON.stringify(expected)}, found ${JSON.stringify(found)}`,
        ];
  });
  assert.equal(misread.length, 0, `The check misreads its samples:\n${misread.join("\n")}`);

  const files = git(
    "ls-files",
    "-z",
    "--cached",
    "--others",
    "--exclude-standard",
    "--",
    "apps",
    "packages"
  )
    .split("\0")
    .filter(file => shippedSource.test(file) && !notShipped.some(pattern => pattern.test(file)));
  const problems = [];
  for (const file of new Set(files)) {
    if (!existsSync(resolve(root, file))) continue;
    const text = read(file);
    if (!/console\.|getLogger\(|\blog\./.test(text)) continue;
    for (const { line, message } of secretLogProblems(text)) {
      problems.push(`${file}:${line}: ${message}`);
    }
  }
  assert.equal(
    problems.length,
    0,
    `Shipped code passes something named like a secret to a log call (${problems.length}):\n${problems.join("\n")}`
  );
}

function checkDesktopAutoUpdater() {
  const expectedRepo = "https://github.com/dvkam/maroni";
  for (const file of ["package.json", "apps/desktop/package.json"]) {
    assert.equal(
      json(file).repository,
      expectedRepo,
      `${file}: repository must point to ${expectedRepo}`
    );
  }
  const builderConfig = read("apps/desktop/electron-builder.yml");
  const publishBlock = builderConfig.match(/^publish:\r?\n((?:[ \t]+.*\r?\n?)*)/m)?.[1] ?? "";
  assert(publishBlock, "apps/desktop/electron-builder.yml is missing a publish block");
  assert.match(
    publishBlock,
    /^\s*provider:\s*github\b/m,
    "electron-builder publish provider must be github"
  );
  assert.match(
    publishBlock,
    /^\s*owner:\s*dvkam\b/m,
    "electron-builder publish owner must be dvkam"
  );
  assert.match(
    publishBlock,
    /^\s*repo:\s*maroni\b/m,
    "electron-builder publish repo must be maroni"
  );
  assert.match(
    publishBlock,
    /^\s*private:\s*false\b/m,
    "electron-builder publish private must be false for public fork"
  );
}

function checkWorkspaceDescriptions() {
  for (const dir of ["apps", "packages"]) {
    const dirPath = resolve(root, dir);
    if (!existsSync(dirPath)) {
      continue;
    }
    for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
      if (!entry.isDirectory()) {
        continue;
      }
      const rel = `${dir}/${entry.name}/package.json`;
      if (!existsSync(resolve(root, rel))) {
        continue;
      }
      const pkg = json(rel);
      assert(
        typeof pkg.description === "string" && pkg.description.trim().length > 0,
        `${rel}: must have a non-empty description`
      );
    }
  }
}

function checkOAuthRedirectOrigins() {
  const html = read("apps/oauth/public/redirect.html");
  // The allowed origins are deploy configuration (apps/oauth/scripts/build.mjs); the source page
  // ships none, and no host this fork does not control may come back.
  assert(
    html.includes("const ALLOWED_EXACT_ORIGINS = new Set([]);"),
    "apps/oauth/public/redirect.html must ship an empty ALLOWED_EXACT_ORIGINS"
  );
  const upstreamHosts = html.match(/[\w.-]*(?:umami|trili)[\w.-]*\.[a-z]{2,}\b/gi) ?? [];
  assert.deepEqual(upstreamHosts, [], "OAuth redirect page must not name upstream hosts");
  const start = html.indexOf("const getTargetOrigin");
  const end = html.indexOf("const targetOrigin = getTargetOrigin();");
  assert(
    start !== -1 && end !== -1 && end > start,
    "apps/oauth/public/redirect.html must define getTargetOrigin"
  );
  const snippet = html.slice(start, end);
  assert(
    !/-git-\.\*|RegExp|\/\^/.test(snippet),
    "OAuth redirect allowlist must be exact origins, not patterns"
  );
  const evaluate = (candidate, origins) =>
    runInNewContext(
      `${snippet}\ngetTargetOrigin();`,
      {
        URL,
        ALLOWED_EXACT_ORIGINS: new Set(origins),
        instanceParams: { redirectToOpener: candidate },
      },
      { filename: "apps/oauth/public/redirect.html", timeout: 1000 }
    );
  const configured = ["https://wallet.example", "http://localhost:5173"];
  for (const allowed of configured) {
    assert.equal(
      evaluate(allowed, configured),
      allowed,
      `Expected OAuth redirect to allow ${allowed}`
    );
    assert.equal(evaluate(allowed, []), null, `Unconfigured OAuth redirect allowed ${allowed}`);
  }
  for (const rejected of [
    "https://evil.com/?https://wallet.example",
    "https://wallet-git-evil.attacker.com/.wallet.example",
    "https://wallet.example.evil.com",
    "https://user:pass@wallet.example",
    "http://localhost:3000",
    "http://127.0.0.1:5173",
    "http://localhost.evil.com",
    "javascript:alert(1)",
  ]) {
    assert.equal(
      evaluate(rejected, configured),
      null,
      `Expected OAuth redirect to reject ${rejected}`
    );
  }
}

// Commands pnpm runs itself, with their aliases, so `pnpm <name>` does not name a package script.
// `test` and `start` are left out on purpose: they run the package's own script.
const pnpmBuiltins = new Set([
  "add",
  "approve-builds",
  "audit",
  "bin",
  "c",
  "cat-file",
  "cat-index",
  "config",
  "create",
  "dedupe",
  "deploy",
  "dlx",
  "doctor",
  "env",
  "exec",
  "fetch",
  "find-hash",
  "i",
  "ignored-builds",
  "import",
  "init",
  "install",
  "install-test",
  "it",
  "la",
  "licenses",
  "link",
  "list",
  "ll",
  "ln",
  "ls",
  "outdated",
  "pack",
  "patch",
  "patch-commit",
  "patch-remove",
  "prune",
  "publish",
  "rb",
  "rebuild",
  "remove",
  "rm",
  "root",
  "run",
  "self-update",
  "server",
  "setup",
  "store",
  "un",
  "uninstall",
  "unlink",
  "up",
  "update",
  "upgrade",
  "why",
]);

// Turbo subcommands that do not name tasks.
const turboSubcommands = new Set([
  "bin",
  "boundaries",
  "completion",
  "daemon",
  "devtools",
  "docs",
  "gen",
  "generate",
  "info",
  "link",
  "login",
  "logout",
  "ls",
  "prune",
  "query",
  "scan",
  "telemetry",
  "unlink",
]);

// Turbo options whose value can follow as a separate word, as in `--filter @maroni/web`.
const turboOptionsWithValue = new Set([
  "--cache",
  "--cache-dir",
  "--cache-workers",
  "--concurrency",
  "--cwd",
  "--env-mode",
  "--filter",
  "--global-deps",
  "--log-order",
  "--log-prefix",
  "--output-logs",
  "--profile",
  "--ui",
  "-F",
]);

// The tasks in the arguments of one `turbo` command: every word after `run` or `watch` (or after
// `turbo` itself when the subcommand is left out) that is not an option or an option's value.
function turboTasksIn(args) {
  const tasks = [];
  let subcommand;
  const words = args.trim().split(/\s+/).filter(Boolean);
  for (let index = 0; index < words.length; index++) {
    const word = words[index].replace(/^["']|["']$/g, "");
    if (word === "--") break;
    if (word.startsWith("-")) {
      if (turboOptionsWithValue.has(word)) index++;
      continue;
    }
    if (subcommand === undefined) {
      subcommand = word;
      if (turboSubcommands.has(word)) return [];
      if (word === "run" || word === "watch") continue;
    }
    tasks.push(word);
  }
  return tasks;
}

// Markdown goes stale silently. Everything it names that this script can look up has to exist:
// linked files, repository paths, pnpm scripts, workspaces, Turbo tasks and tool versions.
function checkMarkdownReferences() {
  const { engines, packageManager, scripts: rootScripts } = json("package.json");
  const pnpmPin = /^pnpm@(\d+\.\d+\.\d+)/.exec(packageManager)?.[1];
  const nodeRange = versionRange(engines.node);
  const turboTasks = json("turbo.json").tasks;
  // `pnpm <name>` also runs a binary from node_modules/.bin when there is no script of that name.
  const binaries = dir => {
    const bin = resolve(root, dir, "node_modules/.bin");
    return new Set(existsSync(bin) ? readdirSync(bin) : []);
  };
  const rootBinaries = binaries(".");
  const workspaces = new Map();
  const workspaceBinaries = new Map();
  for (const dir of ["apps", "packages"]) {
    for (const entry of readdirSync(resolve(root, dir), { withFileTypes: true })) {
      const file = `${dir}/${entry.name}/package.json`;
      if (!entry.isDirectory() || !existsSync(resolve(root, file))) continue;
      const { name, scripts } = json(file);
      workspaces.set(name, scripts ?? {});
      workspaceBinaries.set(name, binaries(`${dir}/${entry.name}`));
    }
  }
  const isPlaceholder = value => /[<>*{}$]/.test(value);
  const problems = [];
  const files = git("ls-files", "-z", "--", "*.md", "*.mdx").split("\0").filter(Boolean);
  const generated = /(?:^|\/)(?:build|coverage|dist|node_modules)(?:\/|$)/;
  // Lines with a known outcome, checked first as if they were a markdown file, so the parsing
  // cannot drift into rejecting valid references or missing typos.
  const samples = [
    ["[readme](/README.md)", []],
    ["[gone](/docs/gone.md)", ["link to missing file /docs/gone.md"]],
    ["`pnpm tsc --noEmit`", []],
    ["`pnpm vitest run`", []],
    ["`pnpm turbo run build`", []],
    ["`pnpm i`", []],
    ["`pnpm list`", []],
    ["`pnpm tset`", ["the root package has no script tset"]],
    ["`turbo watch build`", []],
    ["`turbo watch tset`", ["unknown Turbo task tset"]],
    ["`turbo prune @maroni/web`", []],
    ["`turbo run build test`", []],
    ["`turbo run build tset`", ["unknown Turbo task tset"]],
    ["`turbo run build --filter @maroni/web`", []],
    ["`turbo --filter=@maroni/web buidl`", ["unknown Turbo task buidl"]],
    ["`turbo run @maroni/web#build`", []],
    ["`turbo run @maroni/web#biuld`", ["unknown Turbo task @maroni/web#biuld"]],
  ];
  const sampleFile = "docs/markdown-check-samples.md";
  const sources = [
    [sampleFile, samples.map(([line]) => line).join("\n")],
    ...files.map(file => [file, read(file)]),
  ];
  for (const [file, text] of sources) {
    let fenced = false;
    for (const [index, line] of text.split(/\r?\n/).entries()) {
      const fail = message => problems.push(`${file}:${index + 1}: ${message}`);
      if (/^\s*```/.test(line)) {
        fenced = !fenced;
        continue;
      }
      // Commands count only where they are written as code, so prose such as "pnpm records" is left alone.
      const code = fenced
        ? line
        : [...line.matchAll(/`([^`]+)`/g)].map(([, span]) => span).join("\n");
      const exists = (target, from = ".") => existsSync(resolve(root, from, target));

      const links = [
        ...line.matchAll(/\]\(([^)\s#]+)(?:#[^)]*)?\)/g),
        ...line.matchAll(/\b(?:src|srcset|href)="([^"\s#]+)"/g),
      ];
      for (const [, target] of links) {
        if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(target)) continue;
        // A leading slash means the repository root, as it does on GitHub.
        const fromRoot = target.startsWith("/");
        if (!exists(fromRoot ? target.slice(1) : target, fromRoot ? "." : dirname(file))) {
          fail(`link to missing file ${target}`);
        }
      }

      const paths = line.matchAll(/`((?:\.github|apps|docs|packages|scripts|tools)\/[^`\s]*)`/g);
      for (const [, reference] of paths) {
        const path = reference.replace(/:\d+(?::\d+)?$/, "");
        if (isPlaceholder(path) || generated.test(path)) continue;
        if (!exists(path)) fail(`missing path ${path}`);
      }

      for (const [, name] of code.matchAll(/--filter[= ]"?(@maroni\/[^\s"`^.]+)/g)) {
        if (!isPlaceholder(name) && !workspaces.has(name)) fail(`unknown workspace ${name}`);
      }
      for (const [, args] of code.matchAll(/\bturbo ([^\n;&|)]*)/g)) {
        for (const task of turboTasksIn(args)) {
          if (isPlaceholder(task)) continue;
          // `pkg#task` names a task of one workspace.
          const name = task.slice(task.indexOf("#") + 1);
          if (!Object.hasOwn(turboTasks, task) && !Object.hasOwn(turboTasks, name)) {
            fail(`unknown Turbo task ${task}`);
          }
        }
      }
      for (const [, filter, run, script] of code.matchAll(
        /\bpnpm (?:--filter[= ]"?(@maroni\/[^\s"`]+)"? )?(run )?([a-z][\w:-]*)(?![\w.]*\.[a-z])/g
      )) {
        if (filter && isPlaceholder(filter)) continue;
        if (!run && pnpmBuiltins.has(script)) continue;
        if (!run && (rootBinaries.has(script) || workspaceBinaries.get(filter)?.has(script))) {
          continue;
        }
        const scripts = filter ? workspaces.get(filter) : rootScripts;
        if (scripts && !Object.hasOwn(scripts, script)) {
          fail(`${filter ?? "the root package"} has no script ${script}`);
        }
      }

      for (const [, version] of line.matchAll(/\bpnpm@?[ ]?(\d+\.\d+\.\d+)\b/g)) {
        if (version !== pnpmPin) fail(`pnpm ${version} is not the pinned ${pnpmPin}`);
      }
      for (const [, version] of line.matchAll(/\bNode(?:\.js)? v?(\d+(?:\.\d+){0,2})\b/g)) {
        if (!containsRange(nodeRange, versionRange(version))) {
          fail(`Node ${version} does not satisfy engines.node ${engines.node}`);
        }
      }
    }
  }
  const isSample = problem => problem.startsWith(`${sampleFile}:`);
  const expected = samples.flatMap(([, messages], index) =>
    messages.map(message => `${sampleFile}:${index + 1}: ${message}`)
  );
  const found = problems.filter(isSample);
  const misread = [
    ...expected.filter(problem => !found.includes(problem)).map(problem => `missed ${problem}`),
    ...found.filter(problem => !expected.includes(problem)).map(problem => `wrong ${problem}`),
  ];
  assert.equal(misread.length, 0, `The check misreads its sample lines:\n${misread.join("\n")}`);
  const stale = problems.filter(problem => !isSample(problem));
  assert.equal(
    stale.length,
    0,
    `Markdown names things that do not exist (${stale.length}):\n${stale.join("\n")}`
  );
}

for (const [name, check] of [
  ["Mainnet iframe origins", checkFrameAncestors],
  ["OAuth redirect exact origins", checkOAuthRedirectOrigins],
  ["Desktop DevTools default and IPC guard", checkDesktopWindow],
  ["Workflow action pins and permissions", checkWorkflowPins],
  ["Desktop auto-updater target", checkDesktopAutoUpdater],
  ["Node and pnpm versions", checkToolVersions],
  ["Workspace package descriptions", checkWorkspaceDescriptions],
  ["Markdown references", checkMarkdownReferences],
  ["New TODO/FIXME task references", checkTodoReferences],
  ["No secrets in log calls", checkSecretLogging],
]) {
  try {
    await check();
    console.log(`PASS ${name}`);
  } catch (error) {
    process.exitCode = 1;
    console.error(`FAIL ${name}: ${Error.isError(error) ? error.message : String(error)}`);
  }
}
