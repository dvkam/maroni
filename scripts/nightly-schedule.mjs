// Decides whether a run of the desktop nightly workflow builds a nightly, and which old nightlies
// the run deletes once its own nightly is published.
//
// Usage:
//   node scripts/nightly-schedule.mjs due --event=<event name> --sha=<commit> [--paused=<value>]
//     Prints `due=true|false` and `reason=<one line for the run summary>`.
//   node scripts/nightly-schedule.mjs cleanup --releases=<file> --publishing=<tag>
//     Reads the JSON of `gh release list --json tagName,isPrerelease,isDraft,publishedAt` and the
//     tag the run is about to publish, and prints `delete=<tags, space-separated>` and `reason=`.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { compareNightlyTags, isNightlyTag, newestNightlyTag } from "./nightly-version.mjs";

// An installed nightly looks for updates in the repository's releases feed and takes the first
// nightly in it, so only the newest nightly has to stay. Fourteen keeps at least two weeks of
// nightlies to go back to when a regression shows up.
export const KEEP_NIGHTLIES = 14;

const commitPattern = /^[0-9a-f]{40}$/;
const short = commit => commit.slice(0, 7);

/** The pause variable pauses scheduled runs unless it is unset, empty or `false`. */
export const isPaused = value => !["", "false"].includes((value ?? "").trim().toLowerCase());

/**
 * A scheduled run builds when there is no nightly yet, or when the commit it builds is not the
 * commit the newest nightly tag points to. A run started by hand always builds.
 *
 * @param {{ event: string, sha: string, paused?: string, newestTag: string | null,
 *   newestCommit: string | null }} input
 * @returns {{ due: boolean, reason: string }}
 */
export function nightlyDue({ event, sha, paused, newestTag, newestCommit }) {
  if (!commitPattern.test(sha ?? "")) throw new Error(`The commit must be a full SHA, not ${sha}`);
  if (newestTag !== null && !commitPattern.test(newestCommit ?? "")) {
    throw new Error(`The newest nightly ${newestTag} has no usable commit: ${newestCommit}`);
  }

  let scheduled;
  if (isPaused(paused)) {
    scheduled = {
      due: false,
      why: "the repository variable NIGHTLY_PAUSED pauses scheduled nightlies; delete it or set it to false to resume them",
    };
  } else if (newestTag === null) {
    scheduled = { due: true, why: "there is no nightly yet" };
  } else if (newestCommit === sha) {
    scheduled = {
      due: false,
      why: `the newest nightly ${newestTag} was already built from ${short(sha)}, the commit this run would build`,
    };
  } else {
    scheduled = {
      due: true,
      why: `this run builds ${short(sha)}, and the newest nightly ${newestTag} was built from ${short(newestCommit)}`,
    };
  }

  if (event === "schedule") {
    return {
      due: scheduled.due,
      reason: `${scheduled.due ? "Building" : "Skipping"} this scheduled run: ${scheduled.why}.`,
    };
  }
  if (event === "workflow_dispatch") {
    return {
      due: true,
      reason:
        "Building: this run was started by hand, which always builds. " +
        `A scheduled run would ${scheduled.due ? "build too" : "skip"}: ${scheduled.why}.`,
    };
  }
  throw new Error(`The nightly workflow does not run on ${event} events`);
}

/**
 * The tags of published nightly prereleases, newest first. Drafts, stable releases, releases
 * whose tag is not a nightly tag and releases whose flags are missing are left out.
 *
 * @param {{ tagName: string, isPrerelease: boolean, isDraft: boolean, publishedAt?: string }[]}
 *   releases
 */
const publishedNightlies = releases =>
  [
    ...new Set(
      releases
        .filter(
          ({ tagName, isPrerelease, isDraft }) =>
            isPrerelease === true &&
            isDraft === false &&
            typeof tagName === "string" &&
            isNightlyTag(tagName)
        )
        .map(({ tagName }) => tagName)
    ),
  ]
    // The version, not the publishing date, decides what is newest: the version rule keeps it
    // increasing, and the updater compares versions.
    .sort((a, b) => compareNightlyTags(b, a));

/**
 * The tags of the published nightly prereleases beyond the newest `keep`, newest first.
 *
 * @param {Parameters<typeof publishedNightlies>[0]} releases
 * @returns {string[]}
 */
export function nightliesToDelete(releases, keep = KEEP_NIGHTLIES) {
  if (!Array.isArray(releases)) throw new Error("The list of releases must be an array");
  if (!Number.isSafeInteger(keep) || keep < 1) {
    throw new Error(`At least one nightly must be kept, not ${keep}`);
  }
  return publishedNightlies(releases).slice(keep);
}

/**
 * The clean-up after publishing `publishing`, which the list of releases may not contain yet.
 *
 * @returns {{ remove: string[], reason: string }}
 */
export function cleanupPlan({ releases, publishing, keep = KEEP_NIGHTLIES }) {
  if (!Array.isArray(releases)) throw new Error("The list of releases must be an array");
  if (!isNightlyTag(publishing ?? "")) throw new Error(`${publishing} is not a nightly tag`);
  const all = [...releases, { tagName: publishing, isPrerelease: true, isDraft: false }];
  const remove = nightliesToDelete(all, keep);
  if (remove.includes(publishing)) {
    throw new Error(`${publishing} is not among the newest ${keep} nightlies`);
  }
  const total = publishedNightlies(all).length;
  const counted = `With ${publishing} there ${total === 1 ? "is 1 nightly" : `are ${total} nightlies`}`;
  const reason =
    remove.length === 0
      ? `${counted}, so the clean-up deletes none: it keeps the newest ${keep}.`
      : `${counted}, so the clean-up deletes ${remove.length === 1 ? "the oldest" : `the ${remove.length} oldest`} and keeps the newest ${keep}: ${remove.join(", ")}.`;
  return { remove, reason };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      event: { type: "string" },
      sha: { type: "string" },
      paused: { type: "string" },
      releases: { type: "string" },
      publishing: { type: "string" },
    },
  });
  const [command] = positionals;
  if (command === "due") {
    const newestTag = newestNightlyTag(git("tag", "--list", "v*").split("\n").filter(Boolean));
    const newestCommit = newestTag
      ? git("rev-parse", "--verify", `refs/tags/${newestTag}^{commit}`)
      : null;
    const { due, reason } = nightlyDue({
      event: values.event,
      sha: values.sha,
      paused: values.paused,
      newestTag,
      newestCommit,
    });
    process.stdout.write(`due=${due}\nreason=${reason}\n`);
  } else if (command === "cleanup") {
    const { remove, reason } = cleanupPlan({
      releases: JSON.parse(readFileSync(values.releases, "utf8")),
      publishing: values.publishing,
    });
    process.stdout.write(`delete=${remove.join(" ")}\nreason=${reason}\n`);
  } else {
    throw new Error(`Unknown command ${command}; use due or cleanup`);
  }
}
