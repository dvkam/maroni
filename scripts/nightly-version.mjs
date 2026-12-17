// Computes the version and tag of a desktop nightly build.
//
// A nightly is `<base>-nightly.<YYYYMMDD>.<run number>`, tagged `v<version>`. The base is the
// version in apps/desktop/package.json, or the patch after the highest stable tag when a stable
// release at or above that version exists, so that every nightly sorts above the last stable
// release and installed nightlies are still offered newer ones. The previous nightly tag is the
// starting point for the release notes.
//
// Usage: node scripts/nightly-version.mjs --run-number <n> [--date <YYYYMMDD>]
// Prints `version=`, `tag=` and `previous_tag=` lines, ready for $GITHUB_OUTPUT.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const number = "(0|[1-9]\\d*)";
const core = `${number}\\.${number}\\.${number}`;
const packageVersionPattern = new RegExp(`^${core}(?:-[0-9A-Za-z.-]+)?(?:\\+[0-9A-Za-z.-]+)?$`);
const stableTagPattern = new RegExp(`^v${core}$`);
const nightlyTagPattern = new RegExp(`^v${core}-nightly\\.(\\d{8})\\.${number}$`);

const compare = (a, b) => {
  for (let index = 0; index < Math.max(a.length, b.length); index++) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) return Math.sign(difference);
  }
  return 0;
};

const parse = (pattern, value) => pattern.exec(value)?.slice(1).map(Number);

const newest = (pattern, tags) =>
  tags
    .map(tag => ({ tag, parts: parse(pattern, tag) }))
    .filter(({ parts }) => parts !== undefined)
    .reduce((best, entry) => (best && compare(best.parts, entry.parts) >= 0 ? best : entry), null);

/** Whether a tag is a nightly tag, `v<base>-nightly.<YYYYMMDD>.<run number>`. */
export const isNightlyTag = tag => nightlyTagPattern.test(tag);

/** Orders two nightly tags by version: negative when `a` is older than `b`. */
export const compareNightlyTags = (a, b) =>
  compare(parse(nightlyTagPattern, a), parse(nightlyTagPattern, b));

/** The newest nightly tag among `tags`, by version, or null when there is none. */
export const newestNightlyTag = tags => newest(nightlyTagPattern, tags)?.tag ?? null;

/**
 * @param {{ packageVersion: string, tags: string[], date: string, runNumber: number }} input
 * @returns {{ version: string, tag: string, previousTag: string | null }}
 */
export function nightlyVersion({ packageVersion, tags, date, runNumber }) {
  const packageBase = parse(packageVersionPattern, packageVersion);
  if (!packageBase) {
    throw new Error(`apps/desktop/package.json has no usable version: ${packageVersion}`);
  }
  if (!/^\d{8}$/.test(date)) {
    throw new Error(`The date must be YYYYMMDD, not ${date}`);
  }
  if (!Number.isSafeInteger(runNumber) || runNumber < 1) {
    throw new Error(`The run number must be a positive integer, not ${runNumber}`);
  }

  const stable = newest(stableTagPattern, tags);
  const base =
    stable && compare(stable.parts, packageBase) >= 0
      ? [stable.parts[0], stable.parts[1], stable.parts[2] + 1]
      : packageBase;
  const version = `${base.join(".")}-nightly.${date}.${runNumber}`;

  const previous = newest(nightlyTagPattern, tags);
  if (previous && compare([...base, Number(date), runNumber], previous.parts) <= 0) {
    throw new Error(
      `${version} would not be newer than the existing nightly ${previous.tag}; ` +
        "installed nightlies would never be offered it"
    );
  }
  return { version, tag: `v${version}`, previousTag: previous?.tag ?? null };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({
    options: { "run-number": { type: "string" }, date: { type: "string" } },
  });
  const root = fileURLToPath(new URL("../", import.meta.url));
  const { version: packageVersion } = JSON.parse(
    readFileSync(resolve(root, "apps/desktop/package.json"), "utf8")
  );
  const tags = execFileSync("git", ["tag", "--list", "v*"], { cwd: root, encoding: "utf8" })
    .split("\n")
    .filter(Boolean);
  const result = nightlyVersion({
    packageVersion,
    tags,
    date: values.date ?? new Date().toISOString().slice(0, 10).replaceAll("-", ""),
    runNumber: Number(values["run-number"]),
  });
  process.stdout.write(
    `version=${result.version}\ntag=${result.tag}\nprevious_tag=${result.previousTag ?? ""}\n`
  );
}
