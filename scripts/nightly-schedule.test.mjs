// Run with: node --test scripts/nightly-schedule.test.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { cleanupPlan, isPaused, nightliesToDelete, nightlyDue } from "./nightly-schedule.mjs";

const head = "a".repeat(40);
const older = "b".repeat(40);
const newestTag = "v0.1.0-nightly.20261210.4";

describe("nightlyDue", () => {
  it("builds a scheduled run when there is no nightly yet", () => {
    const { due, reason } = nightlyDue({
      event: "schedule",
      sha: head,
      newestTag: null,
      newestCommit: null,
    });
    assert.equal(due, true);
    assert.match(reason, /^Building this scheduled run: there is no nightly yet\.$/);
  });

  it("builds a scheduled run when main moved past the newest nightly", () => {
    const { due, reason } = nightlyDue({
      event: "schedule",
      sha: head,
      newestTag,
      newestCommit: older,
    });
    assert.equal(due, true);
    assert.match(reason, /builds aaaaaaa, and the newest nightly .* was built from bbbbbbb/);
  });

  it("skips a scheduled run when the newest nightly was built from the same commit", () => {
    const { due, reason } = nightlyDue({
      event: "schedule",
      sha: head,
      newestTag,
      newestCommit: head,
    });
    assert.equal(due, false);
    assert.match(reason, /^Skipping this scheduled run: the newest nightly v0\.1\.0-nightly/);
  });

  it("skips a scheduled run while paused, even without any nightly", () => {
    for (const paused of ["true", "TRUE", " yes ", "1"]) {
      const { due, reason } = nightlyDue({
        event: "schedule",
        sha: head,
        paused,
        newestTag: null,
        newestCommit: null,
      });
      assert.equal(due, false, paused);
      assert.match(reason, /NIGHTLY_PAUSED pauses scheduled nightlies/);
    }
  });

  it("treats an unset, empty or false pause variable as not paused", () => {
    for (const paused of [undefined, "", " ", "false", " False "]) {
      assert.equal(isPaused(paused), false, String(paused));
    }
  });

  it("always builds a run started by hand, and says what a scheduled run would do", () => {
    const cases = [
      { paused: "true", newestCommit: older, would: /would skip: the repository variable/ },
      { paused: "", newestCommit: head, would: /would skip: the newest nightly/ },
      { paused: "", newestCommit: older, would: /would build too: this run builds/ },
    ];
    for (const { paused, newestCommit, would } of cases) {
      const { due, reason } = nightlyDue({
        event: "workflow_dispatch",
        sha: head,
        paused,
        newestTag,
        newestCommit,
      });
      assert.equal(due, true);
      assert.match(reason, /^Building: this run was started by hand, which always builds\. /);
      assert.match(reason, would);
    }
  });

  it("rejects other events and unusable commits", () => {
    const valid = { event: "schedule", sha: head, newestTag, newestCommit: older };
    assert.throws(() => nightlyDue({ ...valid, event: "push" }), /does not run on push events/);
    assert.throws(() => nightlyDue({ ...valid, sha: "abc1234" }), /full SHA/);
    assert.throws(() => nightlyDue({ ...valid, sha: undefined }), /full SHA/);
    assert.throws(() => nightlyDue({ ...valid, newestCommit: null }), /no usable commit/);
  });
});

const day = index => `202612${String(index).padStart(2, "0")}`;
const nightly = (index, overrides = {}) => ({
  tagName: `v0.1.0-nightly.${day(index)}.${index}`,
  isPrerelease: true,
  isDraft: false,
  publishedAt: `2026-12-${String(index).padStart(2, "0")}T02:40:00Z`,
  ...overrides,
});
const nightlies = count => Array.from({ length: count }, (_, index) => nightly(index + 1));

describe("nightliesToDelete", () => {
  it("deletes nothing while there are at most 14 nightlies", () => {
    assert.deepEqual(nightliesToDelete([]), []);
    assert.deepEqual(nightliesToDelete(nightlies(3)), []);
    assert.deepEqual(nightliesToDelete(nightlies(14)), []);
  });

  it("deletes the nightlies beyond the newest 14, newest first", () => {
    assert.deepEqual(nightliesToDelete(nightlies(17)), [
      "v0.1.0-nightly.20261203.3",
      "v0.1.0-nightly.20261202.2",
      "v0.1.0-nightly.20261201.1",
    ]);
  });

  it("never selects or counts stable releases, drafts or other prereleases", () => {
    const others = [
      { tagName: "v0.1.0", isPrerelease: false, isDraft: false },
      { tagName: "v0.0.1", isPrerelease: false, isDraft: false },
      // A draft has no tag yet; one of this workflow's drafts is reused by a re-run.
      nightly(0, { isDraft: true, publishedAt: null }),
      { tagName: "v0.2.0", isPrerelease: false, isDraft: true },
      // A nightly tag on a release that is not a prerelease was changed by hand: left alone.
      nightly(0, { tagName: "v0.0.9-nightly.20261101.1", isPrerelease: false }),
      { tagName: "v0.1.0-beta.20261101.1", isPrerelease: true, isDraft: false },
      { tagName: "v0.1.0-rc.1", isPrerelease: true, isDraft: false },
      { tagName: "nightly", isPrerelease: true, isDraft: false },
      { tagName: "v0.1.0-nightly.20261101", isPrerelease: true, isDraft: false },
      { tagName: "desktop-v0.1.0-nightly.20261101.1", isPrerelease: true, isDraft: false },
      { tagName: "v0.1.0-nightly.20261101.1-hotfix", isPrerelease: true, isDraft: false },
      // Missing flags never count as a published prerelease.
      { tagName: "v0.0.8-nightly.20261101.1" },
      { tagName: "v0.0.7-nightly.20261101.1", isPrerelease: "true", isDraft: "false" },
      { isPrerelease: true, isDraft: false },
    ];
    assert.deepEqual(nightliesToDelete([...others, ...nightlies(14)]), []);
    assert.deepEqual(nightliesToDelete([...nightlies(15), ...others]), [
      "v0.1.0-nightly.20261201.1",
    ]);
    assert.deepEqual(nightliesToDelete(others, 1), []);
  });

  it("orders by version, not by list order or publishing date", () => {
    const releases = [
      // The newest version was published first, for example by a re-run of an older draft.
      nightly(9, { tagName: "v0.1.1-nightly.20261201.10", publishedAt: "2026-11-01T00:00:00Z" }),
      nightly(1, { tagName: "v0.1.0-nightly.20261231.9" }),
      nightly(2, { tagName: "v0.1.0-nightly.20261231.10" }),
      nightly(3, { tagName: "v0.1.0-nightly.20261230.11" }),
    ];
    assert.deepEqual(nightliesToDelete(releases, 2), [
      "v0.1.0-nightly.20261231.9",
      "v0.1.0-nightly.20261230.11",
    ]);
  });

  it("counts a tag listed twice once", () => {
    assert.deepEqual(nightliesToDelete([...nightlies(2), nightly(2)], 2), []);
  });

  it("always keeps at least one nightly", () => {
    for (const keep of [0, -1, 1.5, Number.NaN]) {
      assert.throws(() => nightliesToDelete(nightlies(3), keep), /At least one nightly/);
    }
    assert.throws(() => nightliesToDelete(undefined), /must be an array/);
  });
});

describe("cleanupPlan", () => {
  const publishing = "v0.1.0-nightly.20261231.99";

  it("counts the nightly about to be published", () => {
    const { remove, reason } = cleanupPlan({ releases: nightlies(14), publishing });
    assert.deepEqual(remove, ["v0.1.0-nightly.20261201.1"]);
    assert.equal(
      reason,
      `With ${publishing} there are 15 nightlies, so the clean-up deletes the oldest and keeps the newest 14: v0.1.0-nightly.20261201.1.`
    );
  });

  it("counts it once when a re-run finds it published already", () => {
    const releases = [
      ...nightlies(13),
      { tagName: publishing, isPrerelease: true, isDraft: false },
    ];
    assert.deepEqual(cleanupPlan({ releases, publishing }).remove, []);
  });

  it("says when it deletes nothing", () => {
    assert.equal(
      cleanupPlan({ releases: [], publishing }).reason,
      `With ${publishing} there is 1 nightly, so the clean-up deletes none: it keeps the newest 14.`
    );
  });

  it("refuses a tag that is not a nightly or not the newest", () => {
    assert.throws(() => cleanupPlan({ releases: [], publishing: "v0.1.0" }), /not a nightly tag/);
    assert.throws(
      () => cleanupPlan({ releases: nightlies(14), publishing: "v0.0.1-nightly.20261231.1" }),
      /not among the newest 14/
    );
  });
});

describe("nightly-schedule.mjs command", () => {
  const script = fileURLToPath(new URL("./nightly-schedule.mjs", import.meta.url));
  const run = (...args) => execFileSync(process.execPath, [script, ...args], { encoding: "utf8" });

  it("decides that a run started by hand builds", () => {
    const output = run("due", "--event=workflow_dispatch", `--sha=${head}`, "--paused=true");
    assert.match(output, /^due=true$/m);
    assert.match(output, /^reason=Building: this run was started by hand/m);
  });

  it("prints the tags to delete", () => {
    const dir = mkdtempSync(join(tmpdir(), "nightly-schedule-"));
    try {
      const file = join(dir, "releases.json");
      writeFileSync(file, JSON.stringify(nightlies(15)));
      const output = run(
        "cleanup",
        `--releases=${file}`,
        "--publishing=v0.1.0-nightly.20261231.99"
      );
      assert.match(output, /^delete=v0\.1\.0-nightly\.20261202\.2 v0\.1\.0-nightly\.20261201\.1$/m);
      assert.match(output, /^reason=With v0\.1\.0-nightly\.20261231\.99 there are 16 nightlies/m);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
