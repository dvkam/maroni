import { execFile, spawn } from "node:child_process";
import { appendFile, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { dirname, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseArgs, promisify } from "node:util";

const execFileAsync = promisify(execFile);
const scriptDir = dirname(fileURLToPath(import.meta.url));
const webDir = resolve(scriptDir, "..");

const rawArgs = process.argv.slice(2);
const cliArgs = rawArgs[0] === "--" ? rawArgs.slice(1) : rawArgs;

const { values } = parseArgs({
  args: cliArgs,
  options: {
    budget: { type: "string", default: resolve(scriptDir, "wire-budget.json") },
    chrome: { type: "string" },
    "idle-ms": { type: "string" },
    report: { type: "string" },
  },
});

function getFreePort() {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close();
        reject(new Error("Failed to allocate an ephemeral TCP port"));
        return;
      }
      const { port } = address;
      server.close(err => (err ? reject(err) : resolvePort(port)));
    });
  });
}

async function waitForServer(url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        return;
      }
    } catch {
      // Server not ready yet
    }
    await delay(250);
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
}

const formatKiB = bytes => `${(bytes / 1024).toFixed(1)} KiB (${bytes.toLocaleString("en-US")} B)`;

const budgetConfig = JSON.parse(await readFile(resolve(values.budget), "utf8"));
const idleMs = values["idle-ms"] !== undefined ? Number(values["idle-ms"]) : budgetConfig.idleMs;
if (!Number.isSafeInteger(idleMs) || idleMs < 0) {
  throw new Error(`Expected a nonnegative integer idleMs, got ${idleMs}`);
}

const port = await getFreePort();
const previewUrl = `http://127.0.0.1:${port}/`;

const require = createRequire(import.meta.url);
const viteBin = resolve(dirname(require.resolve("vite/package.json")), "bin/vite.js");
const preview = spawn(
  process.execPath,
  [viteBin, "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
  {
    cwd: webDir,
    detached: process.platform !== "win32",
    stdio: ["ignore", "pipe", "pipe"],
  }
);

let previewStderr = "";
preview.stderr.on("data", chunk => {
  previewStderr += chunk.toString();
});

try {
  await waitForServer(previewUrl);

  const measureArgs = [
    resolve(scriptDir, "measure-wire.mjs"),
    "--url",
    previewUrl,
    "--idle-ms",
    String(idleMs),
  ];
  if (values.chrome) {
    measureArgs.push("--chrome", values.chrome);
  }

  const { stdout } = await execFileAsync(process.execPath, measureArgs, {
    cwd: resolve(webDir, "../.."),
    maxBuffer: 16 * 1024 * 1024,
  });

  const measured = JSON.parse(stdout);
  const phaseTotal = name =>
    measured.endpointEstimates.byPhase.find(entry => entry.phase === name)?.total ?? 0;

  const checks = [
    {
      metric: "Transport total (NetLog)",
      measured: measured.transport.total,
      budget: budgetConfig.budgets.transportTotalBytes,
    },
    {
      metric: "Load phase (CDP)",
      measured: phaseTotal("load"),
      budget: budgetConfig.budgets.loadTotalBytes,
    },
    {
      metric: "Onboard phase (CDP)",
      measured: phaseTotal("onboard"),
      budget: budgetConfig.budgets.onboardTotalBytes,
    },
    {
      metric: `Idle phase ${idleMs}ms (CDP)`,
      measured: phaseTotal("idle"),
      budget: budgetConfig.budgets.idleTotalBytes,
    },
  ].map(check => ({
    ...check,
    passed: check.measured <= check.budget,
  }));

  const passed = checks.every(check => check.passed);

  const lines = [
    "### Web Wire-Byte Budget",
    "",
    "| Metric | Measured | Budget | Status |",
    "| --- | ---: | ---: | --- |",
    ...checks.map(
      check =>
        `| ${check.metric} | ${formatKiB(check.measured)} | ${formatKiB(check.budget)} | ${check.passed ? "PASS" : "FAIL"} |`
    ),
    "",
  ];
  const summary = lines.join("\n");
  console.log(summary);

  if (process.env.GITHUB_STEP_SUMMARY) {
    await appendFile(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
  }

  if (values.report) {
    await writeFile(
      resolve(values.report),
      JSON.stringify({ passed, budget: budgetConfig, checks, measured }, null, 2)
    );
  }

  if (!passed) {
    process.exitCode = 1;
  }
} catch (error) {
  if (previewStderr.trim()) {
    console.error(`Preview server stderr:\n${previewStderr}`);
  }
  throw error;
} finally {
  if (preview.pid) {
    try {
      if (process.platform !== "win32") {
        process.kill(-preview.pid, "SIGTERM");
      } else {
        preview.kill("SIGTERM");
      }
    } catch {
      // Preview server already exited
    }
  }
  preview.stdout?.destroy();
  preview.stderr?.destroy();
  preview.unref();
}
