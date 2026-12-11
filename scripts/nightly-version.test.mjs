// Run with: node --test scripts/nightly-version.test.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

import { nightlyVersion } from "./nightly-version.mjs";

const date = "20261211";

describe("nightlyVersion", () => {
  it("uses the package version when there are no tags", () => {
    assert.deepEqual(nightlyVersion({ packageVersion: "0.1.0", tags: [], date, runNumber: 7 }), {
      version: "0.1.0-nightly.20261211.7",
      tag: "v0.1.0-nightly.20261211.7",
      previousTag: null,
    });
  });

  it("drops a pre-release part of the package version", () => {
    const { version } = nightlyVersion({
      packageVersion: "0.2.0-rc.1",
      tags: [],
      date,
      runNumber: 1,
    });
    assert.equal(version, "0.2.0-nightly.20261211.1");
  });

  it("moves past a stable tag equal to the package version", () => {
    const { version } = nightlyVersion({
      packageVersion: "0.1.0",
      tags: ["v0.1.0"],
      date,
      runNumber: 3,
    });
    assert.equal(version, "0.1.1-nightly.20261211.3");
  });

  it("moves past the highest stable tag above the package version", () => {
    const { version } = nightlyVersion({
      packageVersion: "0.1.0",
      tags: ["v0.2.9", "v0.3.2", "v0.3.10", "v0.1.0"],
      date,
      runNumber: 3,
    });
    assert.equal(version, "0.3.11-nightly.20261211.3");
  });

  it("keeps the package version when every stable tag is older", () => {
    const { version } = nightlyVersion({
      packageVersion: "0.1.0",
      tags: ["v0.0.9"],
      date,
      runNumber: 3,
    });
    assert.equal(version, "0.1.0-nightly.20261211.3");
  });

  it("does not treat pre-release or malformed tags as stable releases", () => {
    const { version } = nightlyVersion({
      packageVersion: "0.1.0",
      tags: ["v0.2.0-beta.20261210.4", "v0.2.0-rc.1", "v0.2.0+build", "0.3.0", "v1.2", "v01.0.0"],
      date,
      runNumber: 3,
    });
    assert.equal(version, "0.1.0-nightly.20261211.3");
  });

  it("follows an older nightly from the same day", () => {
    assert.deepEqual(
      nightlyVersion({
        packageVersion: "0.1.0",
        tags: ["v0.1.0-nightly.20261211.4", "v0.1.0-nightly.20261210.3"],
        date,
        runNumber: 5,
      }),
      {
        version: "0.1.0-nightly.20261211.5",
        tag: "v0.1.0-nightly.20261211.5",
        previousTag: "v0.1.0-nightly.20261211.4",
      }
    );
  });

  it("compares run numbers as numbers", () => {
    const { previousTag } = nightlyVersion({
      packageVersion: "0.1.0",
      tags: ["v0.1.0-nightly.20261211.9", "v0.1.0-nightly.20261211.10"],
      date,
      runNumber: 11,
    });
    assert.equal(previousTag, "v0.1.0-nightly.20261211.10");
  });

  it("follows nightlies of the previous base after a stable release", () => {
    assert.deepEqual(
      nightlyVersion({
        packageVersion: "0.1.0",
        tags: ["v0.1.0-nightly.20261212.8", "v0.1.0"],
        date: "20261213",
        runNumber: 9,
      }),
      {
        version: "0.1.1-nightly.20261213.9",
        tag: "v0.1.1-nightly.20261213.9",
        previousTag: "v0.1.0-nightly.20261212.8",
      }
    );
  });

  it("refuses a version equal to an existing nightly", () => {
    assert.throws(
      () =>
        nightlyVersion({
          packageVersion: "0.1.0",
          tags: ["v0.1.0-nightly.20261211.5"],
          date,
          runNumber: 5,
        }),
      /would not be newer than the existing nightly v0\.1\.0-nightly\.20261211\.5/
    );
  });

  it("refuses a version below the newest nightly", () => {
    for (const tags of [
      ["v0.1.0-nightly.20261211.6"],
      ["v0.1.0-nightly.20261212.1"],
      ["v0.2.0-nightly.20261201.1"],
    ]) {
      assert.throws(
        () => nightlyVersion({ packageVersion: "0.1.0", tags, date, runNumber: 5 }),
        /would not be newer/
      );
    }
  });

  it("rejects unusable input", () => {
    const valid = { packageVersion: "0.1.0", tags: [], date, runNumber: 1 };
    assert.throws(() => nightlyVersion({ ...valid, packageVersion: "1.2" }), /no usable version/);
    assert.throws(() => nightlyVersion({ ...valid, date: "2026-12-11" }), /YYYYMMDD/);
    assert.throws(() => nightlyVersion({ ...valid, runNumber: 0 }), /positive integer/);
    assert.throws(() => nightlyVersion({ ...valid, runNumber: Number.NaN }), /positive integer/);
  });
});

describe("nightly-version.mjs command", () => {
  it("prints the outputs for the workflow", () => {
    const script = fileURLToPath(new URL("./nightly-version.mjs", import.meta.url));
    const output = execFileSync(
      process.execPath,
      [script, "--run-number", "42", "--date", "20300101"],
      { encoding: "utf8" }
    );
    assert.match(output, /^version=\d+\.\d+\.\d+-nightly\.20300101\.42$/m);
    assert.match(output, /^tag=v\d+\.\d+\.\d+-nightly\.20300101\.42$/m);
    assert.match(output, /^previous_tag=.*$/m);
  });
});
