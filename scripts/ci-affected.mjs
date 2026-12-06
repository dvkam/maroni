import { execFileSync, spawnSync } from "node:child_process";
import { parseArgs } from "node:util";

const GLOBAL_FILES = new Set([
  ".editorconfig",
  ".gitignore",
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "turbo.json",
  "oxlint.config.mts",
  "oxfmt.config.mts",
  "vitest-env.d.ts",
  "vitest.config.mts",
  "scripts/check-repository.mjs",
  "scripts/ci-affected.mjs",
]);

const GLOBAL_PREFIXES = [".github/workflows/", "tools/", "types/"];

function gitChangedFiles(base) {
  const output = execFileSync("git", ["diff", "--name-only", `${base}...HEAD`], {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  }).trim();
  return output ? output.split("\n") : [];
}

function isGlobalChange(files) {
  return files.some(
    file => GLOBAL_FILES.has(file) || GLOBAL_PREFIXES.some(prefix => file.startsWith(prefix))
  );
}

function affectedPackages(base) {
  const output = execFileSync(
    "pnpm",
    ["exec", "turbo", "ls", `--filter=...[${base}...HEAD]`, "--output=json"],
    { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }
  );
  const jsonStart = output.indexOf("{");
  if (jsonStart === -1) {
    throw new Error(`Unexpected turbo ls output:\n${output}`);
  }
  const parsed = JSON.parse(output.slice(jsonStart));
  return (parsed.packages?.items ?? []).map(item => item.name);
}

const separatorIndex = process.argv.indexOf("--");
const scriptArgs =
  separatorIndex === -1 ? process.argv.slice(2) : process.argv.slice(2, separatorIndex);
const turboTasks = separatorIndex === -1 ? [] : process.argv.slice(separatorIndex + 1);

const { values } = parseArgs({
  args: scriptArgs,
  options: {
    base: { type: "string" },
    "check-package": { type: "string" },
  },
});

const base = values.base?.trim() || "";
const checkPackage = values["check-package"]?.trim() || "";

if (checkPackage) {
  if (!base) {
    console.log("true");
    process.exit(0);
  }
  const changed = gitChangedFiles(base);
  if (isGlobalChange(changed)) {
    console.log("true");
    process.exit(0);
  }
  const affected = affectedPackages(base);
  console.log(affected.includes(checkPackage) ? "true" : "false");
  process.exit(0);
}

if (turboTasks.length === 0) {
  console.error("Usage: node scripts/ci-affected.mjs [--base <ref>] -- <turbo-tasks...>");
  process.exit(1);
}

const turboArgs = ["exec", "turbo", "run", ...turboTasks];

if (base) {
  const changed = gitChangedFiles(base);
  if (isGlobalChange(changed)) {
    console.log(`Global config changed against ${base}; running full workspace.`);
  } else {
    const affected = affectedPackages(base);
    if (affected.length === 0) {
      console.log(`No workspace packages affected against ${base}; skipping turbo tasks.`);
      process.exit(0);
    }
    console.log(`Affected packages against ${base} (${affected.length}): ${affected.join(", ")}`);
    turboArgs.push(`--filter=...[${base}...HEAD]`);
  }
} else {
  console.log("Running full workspace.");
}

const result = spawnSync("pnpm", turboArgs, { stdio: "inherit" });
process.exit(result.status ?? 1);
