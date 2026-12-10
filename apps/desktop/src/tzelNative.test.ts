import { chmod, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createTzelNative, localDocker, registerTzelNative } from "../public/tzel-native.js";

const rollup = "sr1Psv7PdY533c4njAW4qg2acbMhi8goqxcK";
const profile = {
  network: "shadownet",
  rollup_address: rollup,
  rollup_node_url: "http://rollup.tzel.tezos.com:8932",
  operator_url: "http://operator.tzel.tezos.com:8787",
  bridge_ticketer: "KT1RCZzNe8G4VQ94YWqb6Xz4q9WGWVdMWSB4",
  dal_fee: 100000,
};
const address = {
  d_j: "01".repeat(32),
  auth_root: "02".repeat(32),
  auth_pub_seed: "03".repeat(32),
  nk_tag: "04".repeat(32),
  ek_d: "05".repeat(1184),
  ek_v: "06".repeat(1184),
};
const floor = { wallet_fingerprint: "07".repeat(32), addr_counter: 0, wots_key_indices: {} };

const keychain = {
  isEncryptionAvailable: () => true,
  getSelectedStorageBackend: () => "test",
  encryptString: (value: string) => Buffer.from(value),
  decryptString: (value: Buffer) => value.toString(),
};

async function fixture() {
  const userData = await mkdtemp(join(tmpdir(), "maroni-tzel-test-"));
  const wallet = join(userData, "tzel-native", "wallet");
  const floorFile = join(wallet, "wallet.json.xmss-floor");
  const confirm = vi.fn(async () => {});
  const checkNetwork = vi.fn(async () => {});
  const launch = vi.fn(async (args: string[], options: { entry?: string } = {}) => {
    if (options.entry === "/bin/cat") {
      return { stdout: JSON.stringify(profile) };
    }
    if (options.entry === "/bin/sh") {
      return {
        stdout: JSON.stringify({
          mode: "view",
          scanned: 1,
          tracked: 1,
          incoming_total: 1,
          outgoing_total: 0,
          spend_status: "unavailable_without_spend_key",
          notes: [{ index: 0, addr_index: 0, cm: "12".repeat(32), value: 1, memo: "cafe" }],
        }),
      };
    }
    if (args.at(-1) === "export-view") {
      return {
        stdout: JSON.stringify({
          mode: "view",
          version: 1,
          incoming_seed: "08".repeat(32),
          addresses: [{ index: 0, ...address }],
          master_sk: "never export this field",
        }),
      };
    }
    const command = args[3];
    let result: object = {};
    if (command === "init") {
      await writeFile(join(wallet, "wallet.json"), "{}");
      await writeFile(floorFile, JSON.stringify(floor));
    } else if (command === "addresses") {
      result = { addresses: [] };
    } else if (command === "receive") {
      await writeFile(floorFile, JSON.stringify({ ...floor, addr_counter: 1 }));
      result = { index: 0, address };
    } else {
      throw new Error("Unexpected invocation");
    }
    return { stdout: JSON.stringify({ schema_version: 1, command, result }) };
  });
  const native = createTzelNative({
    userData,
    safeStorage: keychain,
    getDocker: () => Promise.resolve(launch),
    checkNetwork,
  });
  return { userData, floorFile, confirm, checkNetwork, launch, native };
}

describe("TzEL native wallet boundary", () => {
  it("creates a receiving address, then recognizes a rolled-back or missing floor as view-only", async () => {
    const { userData, floorFile, native, confirm } = await fixture();
    try {
      expect(await native.status()).toMatchObject({ state: "uninitialized" });
      expect(await native.initialize(confirm)).toMatchObject({
        state: "ready",
        submissionAvailable: false,
      });
      expect(await native.receive(confirm)).toEqual({ index: 0, address });
      await writeFile(floorFile, JSON.stringify(floor));
      expect(await native.status()).toMatchObject({ state: "view-only" });
      await rm(floorFile);
      await expect(native.receive(confirm)).rejects.toThrow("original TzEL signing device");
      expect(await native.status()).toMatchObject({ state: "view-only" });
    } finally {
      await rm(userData, { force: true, recursive: true });
    }
  });

  it("blocks funding and spending before prompting or contacting a network", async () => {
    const { userData, native, confirm, checkNetwork, launch } = await fixture();
    try {
      await native.initialize(confirm);
      await expect(native.prepareDeposit({ amountMutez: "500000" }, confirm)).rejects.toThrow(
        "unavailable"
      );
      await expect(
        native.send({ recipient: address, amountMutez: "500000" }, confirm)
      ).rejects.toThrow("unavailable");
      expect(confirm).toHaveBeenCalledTimes(1);
      expect(checkNetwork).not.toHaveBeenCalled();
      expect(launch.mock.calls.flat(2)).not.toContain("deposit");
      expect(launch.mock.calls.flat(2)).not.toContain("send");
    } finally {
      await rm(userData, { force: true, recursive: true });
    }
  });

  it("resumes after the profile was saved and wallet initialization failed", async () => {
    const { userData, native, confirm, launch } = await fixture();
    try {
      const run = launch.getMockImplementation();
      launch.mockImplementationOnce((args, options) => {
        if (!run) {
          throw new Error("Missing test wallet");
        }
        return run(args, options);
      });
      launch.mockRejectedValueOnce(new Error("CLI unavailable"));
      await expect(native.initialize(confirm)).rejects.toThrow("could not complete");
      expect(await native.initialize(confirm)).toMatchObject({ state: "ready" });
    } finally {
      await rm(userData, { force: true, recursive: true });
    }
  });

  it("reopens on the original device and stays view-only when original signing state is unavailable", async () => {
    const { userData, native, confirm, launch } = await fixture();
    try {
      await native.initialize(confirm);
      const getDocker = vi
        .fn(() => Promise.resolve(launch))
        .mockRejectedValueOnce(new Error("Docker temporarily unavailable"));
      const reopened = createTzelNative({ userData, safeStorage: keychain, getDocker });
      expect(await reopened.status()).toEqual({
        state: "unavailable",
        message: "The native TzEL wallet or its data is unavailable.",
      });
      expect(await reopened.status()).toMatchObject({ state: "ready", submissionAvailable: false });
      expect(getDocker).toHaveBeenCalledTimes(2);

      const restored = createTzelNative({
        userData,
        safeStorage: {
          ...keychain,
          decryptString: () => {
            throw new Error("Different device keychain");
          },
        },
        getDocker: () => Promise.resolve(launch),
      });
      expect(await restored.status()).toMatchObject({ state: "view-only" });
      await expect(restored.receive(confirm)).rejects.toThrow("original TzEL signing device");
      expect(confirm).toHaveBeenCalledTimes(1);

      await rm(join(userData, "tzel-native", "wallet", "wallet.json"));
      expect(await reopened.status()).toMatchObject({ state: "view-only" });
      await expect(reopened.initialize(confirm)).rejects.toThrow("original TzEL signing device");
    } finally {
      await rm(userData, { force: true, recursive: true });
    }
  });

  it("serializes native mutations while the user is deciding in the confirmation dialog", async () => {
    const { userData, native, confirm } = await fixture();
    try {
      await native.initialize(confirm);
      const approval = Promise.withResolvers<void>();
      const enteredDialog = Promise.withResolvers<void>();
      const receiving = native.receive(() => {
        enteredDialog.resolve();
        return approval.promise;
      });
      await enteredDialog.promise;
      await expect(native.receive(confirm)).rejects.toThrow("already working");
      approval.resolve();
      await expect(receiving).resolves.toMatchObject({ index: 0 });
    } finally {
      await rm(userData, { force: true, recursive: true });
    }
  });

  it("keeps recovery material out of IPC results and strips it and memos from status", async () => {
    const { userData, native, confirm } = await fixture();
    try {
      await native.initialize(confirm);
      const recovery = join(userData, "view-recovery.json");
      expect(
        await native.exportViewMaterial(confirm, () => Promise.resolve(recovery))
      ).toBeUndefined();
      const saved = JSON.parse(await readFile(recovery, "utf8"));
      expect(saved).toMatchObject({ mode: "view", incoming_seed: "08".repeat(32) });
      expect(saved).not.toHaveProperty("master_sk");
      const snapshot = await native.exportViewStatus(confirm);
      expect(snapshot).not.toContain("incoming_seed");
      expect(snapshot).not.toContain("cafe");
      expect(JSON.parse(snapshot)).toMatchObject({ notes: [{ memo: "", value: 1 }] });
    } finally {
      await rm(userData, { force: true, recursive: true });
    }
  });

  it("preserves large u64 note values and u128 totals in native balances and exports", async () => {
    const { userData, native, confirm, launch } = await fixture();
    try {
      await native.initialize(confirm);
      launch.mockResolvedValueOnce({
        stdout: `{"schema_version":1,"command":"addresses","result":{"addresses":[{"index":0,"address":${JSON.stringify(address)},"balance":36893488147419103230,"available":1,"notes":2}]}}`,
      });
      expect(await native.status()).toMatchObject({
        state: "ready",
        addresses: [{ index: 0, balance: "36893488147419103230", available: "1", notes: 2 }],
      });
      const commitment = "12".repeat(32);
      launch.mockResolvedValueOnce({
        stdout: `{"mode":"view","scanned":2,"tracked":2,"incoming_total":36893488147419103230,"outgoing_total":0,"spend_status":"unavailable_without_spend_key","notes":[{"index":0,"addr_index":0,"cm":"${commitment}","value":18446744073709551615},{"index":1,"addr_index":0,"cm":"${commitment}","value":18446744073709551615}]}`,
      });
      const snapshot = await native.exportViewStatus(confirm);
      expect(snapshot).toContain('"incoming_total":36893488147419103230');
      expect(snapshot.match(/"value":18446744073709551615/g)).toHaveLength(2);
    } finally {
      await rm(userData, { force: true, recursive: true });
    }
  });

  it("rejects IPC from a foreign top-level document and a subframe", async () => {
    const handlers = new Map<string, (event: object) => Promise<unknown>>();
    const frame = { url: "https://other.invalid/" };
    const contents = { mainFrame: frame };
    registerTzelNative({
      app: { getPath: () => tmpdir() },
      ipcMain: {
        handle: (name: string, handler: (event: object) => Promise<unknown>) =>
          handlers.set(name, handler),
      },
      dialog: { showMessageBox: vi.fn() },
      safeStorage: keychain,
      getWindow: () => ({ webContents: contents }),
      appURL: "app://assets/index.html",
    });
    const handler = handlers.get("tzel-native:status");
    expect(handler).toBeDefined();
    await expect(handler?.({ sender: contents, senderFrame: frame })).rejects.toThrow(
      "desktop window"
    );
    await expect(
      handler?.({ sender: contents, senderFrame: { url: "app://assets/index.html#/tokens" } })
    ).rejects.toThrow("desktop window");
  });

  it("requires native approval from the trusted desktop page before opening the recovery save dialog", async () => {
    const { userData, native, confirm } = await fixture();
    try {
      await native.initialize(confirm);
      const handlers = new Map<string, (event: object) => Promise<unknown>>();
      const frame = { url: "app://assets/index.html#/tokens" };
      const contents = { mainFrame: frame };
      const dialog = {
        showMessageBox: vi.fn(() => Promise.resolve({ response: 1 })),
        showSaveDialog: vi.fn(() => Promise.resolve({ canceled: true })),
      };
      registerTzelNative({
        app: { getPath: () => userData },
        ipcMain: {
          handle: (name: string, handler: (event: object) => Promise<unknown>) =>
            handlers.set(name, handler),
        },
        dialog,
        safeStorage: keychain,
        getWindow: () => ({ webContents: contents }),
        appURL: "app://assets/index.html",
      });
      const exportViewMaterial = handlers.get("tzel-native:exportViewMaterial");
      const event = { sender: contents, senderFrame: frame };
      expect(exportViewMaterial).toBeDefined();

      dialog.showMessageBox.mockResolvedValueOnce({ response: 0 });
      await expect(exportViewMaterial?.(event)).rejects.toThrow("action canceled");
      expect(dialog.showSaveDialog).not.toHaveBeenCalled();

      dialog.showMessageBox.mockImplementationOnce(() => {
        frame.url = "https://other.invalid/";
        return Promise.resolve({ response: 1 });
      });
      await expect(exportViewMaterial?.(event)).rejects.toThrow("action canceled");
      expect(dialog.showSaveDialog).not.toHaveBeenCalled();

      frame.url = "app://assets/index.html#/tokens";
      await expect(exportViewMaterial?.(event)).resolves.toBeUndefined();
      expect(dialog.showSaveDialog).toHaveBeenCalledTimes(1);
    } finally {
      await rm(userData, { force: true, recursive: true });
    }
  });

  it("requires native confirmation before wiping local wallet data and returns cleanly when canceled or absent", async () => {
    const { userData, native, confirm } = await fixture();
    try {
      const walletDir = join(userData, "tzel-native", "wallet");
      const markerFile = join(userData, "tzel-native", "original-device");

      // Idempotent without prompting before any native wallet is created.
      await expect(native.clearLocalWallet(confirm)).resolves.toBe(true);
      expect(confirm).not.toHaveBeenCalled();

      await native.initialize(confirm);
      expect((await stat(walletDir)).isDirectory()).toBe(true);
      expect((await stat(markerFile)).isFile()).toBe(true);

      const handlers = new Map<string, (event: object) => Promise<unknown>>();
      const frame = { url: "app://assets/index.html#/settings" };
      const contents = { mainFrame: frame };
      const dialog = {
        showMessageBox: vi.fn(() => Promise.resolve({ response: 0 })),
      };
      registerTzelNative({
        app: { getPath: () => userData },
        ipcMain: {
          handle: (name: string, handler: (event: object) => Promise<unknown>) =>
            handlers.set(name, handler),
        },
        dialog,
        safeStorage: keychain,
        getWindow: () => ({ webContents: contents }),
        appURL: "app://assets/index.html",
      });

      const clearLocalWallet = handlers.get("tzel-native:clearLocalWallet");
      expect(clearLocalWallet).toBeDefined();

      // Canceling the native OS dialog returns false and leaves wallet files intact.
      await expect(clearLocalWallet?.({ sender: contents, senderFrame: frame })).resolves.toBe(
        false
      );
      expect(dialog.showMessageBox).toHaveBeenCalledTimes(1);
      expect((await stat(walletDir)).isDirectory()).toBe(true);
      expect((await stat(markerFile)).isFile()).toBe(true);
      expect(await native.status()).toMatchObject({ state: "ready" });

      // Confirming wipes the local native wallet directory and device marker.
      dialog.showMessageBox.mockResolvedValueOnce({ response: 1 });
      await expect(clearLocalWallet?.({ sender: contents, senderFrame: frame })).resolves.toBe(
        true
      );
      expect(dialog.showMessageBox).toHaveBeenCalledTimes(2);

      await expect(stat(walletDir)).rejects.toMatchObject({ code: "ENOENT" });
      await expect(stat(markerFile)).rejects.toMatchObject({ code: "ENOENT" });
      expect(await native.status()).toEqual({ state: "uninitialized" });

      // Idempotent without prompting again once already wiped.
      await expect(clearLocalWallet?.({ sender: contents, senderFrame: frame })).resolves.toBe(
        true
      );
      expect(dialog.showMessageBox).toHaveBeenCalledTimes(2);
    } finally {
      await rm(userData, { force: true, recursive: true });
    }
  });

  it("replaces an existing recovery export file atomically with private 0o600 permissions", async () => {
    const { userData, native, confirm } = await fixture();
    try {
      await native.initialize(confirm);
      const recovery = join(userData, "view-recovery.json");
      await writeFile(recovery, "stale recovery export", { mode: 0o644 });
      if (process.platform !== "win32") {
        await chmod(recovery, 0o644);
      }

      await expect(
        native.exportViewMaterial(confirm, () => Promise.resolve(recovery))
      ).resolves.toBeUndefined();

      const saved = JSON.parse(await readFile(recovery, "utf8"));
      expect(saved).toMatchObject({ mode: "view", version: 1, incoming_seed: "08".repeat(32) });
      expect(saved).not.toHaveProperty("master_sk");
      if (process.platform !== "win32") {
        expect((await stat(recovery)).mode & 0o777).toBe(0o600);
      }
      const leftoverTempFiles = (await readdir(userData)).filter(name =>
        name.startsWith("view-recovery.json.")
      );
      expect(leftoverTempFiles).toEqual([]);
    } finally {
      await rm(userData, { force: true, recursive: true });
    }
  });

  it("resolves Docker Desktop from standard macOS locations when docker is not on PATH", async () => {
    const macDocker = "/Applications/Docker.app/Contents/Resources/bin/docker";
    const exec = vi.fn((_file: string, args: string[]) => {
      if (args[0] === "context") {
        return Promise.resolve({ stdout: "unix:///Users/alice/.docker/run/docker.sock\n" });
      }
      if (args.includes("image")) {
        return Promise.resolve({ stdout: "sha256:test-image\n" });
      }
      if (args.includes("info")) {
        return Promise.resolve({ stdout: "[]\n" });
      }
      return Promise.resolve({
        stdout: '{"schema_version":1,"command":"addresses","result":{"addresses":[]}}\n',
      });
    });

    const run = await localDocker({
      exec,
      platform: "darwin",
      env: { PATH: "/usr/bin:/bin:/usr/sbin:/sbin", HOME: "/Users/alice" },
      isExecutable: file => Promise.resolve(file === macDocker),
    });

    await run(["--json", "addresses"]);

    expect(exec).toHaveBeenCalledTimes(4);
    expect(exec.mock.calls.map(([file]) => file)).toEqual([
      macDocker,
      macDocker,
      macDocker,
      macDocker,
    ]);
    expect(exec.mock.calls[0]?.[1]).toEqual([
      "context",
      "inspect",
      "--format",
      "{{.Endpoints.docker.Host}}",
    ]);
    expect(exec.mock.calls[3]?.[1]).toContain("--host");
    expect(exec.mock.calls[3]?.[1]).toContain("unix:///Users/alice/.docker/run/docker.sock");
  });
});
