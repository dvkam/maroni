const { execFile } = require("node:child_process");
const { createHash, randomUUID } = require("node:crypto");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { promisify } = require("node:util");

const WALLET_IMAGE =
  "ghcr.io/trilitech/tzel-wallet@sha256:792298cd5f300a3b297c44db17d9a3be8adb941cc29c5a12ce84292dd046a58f";
const WALLET_DIRECTORY = "/maroni-tzel";
const NATIVE_WALLET = `${WALLET_DIRECTORY}/wallet.json`;
const OFFICIAL_PROFILE = "/usr/local/share/tzel/profile-shadownet.json";
const ROLLUP_URL = "http://rollup.tzel.tezos.com:8932";
const OPERATOR_URL = "http://operator.tzel.tezos.com:8787";
const PROVER_URL = "https://proving.tzel.tezos.com";
const PRIVATE_TRANSACTIONS_ENABLED = false;
const ROLLUP_ADDRESS = "sr1Psv7PdY533c4njAW4qg2acbMhi8goqxcK";
const BRIDGE_TICKETER = "KT1RCZzNe8G4VQ94YWqb6Xz4q9WGWVdMWSB4";
const AUTH_DOMAIN = "f1e4e757b5cc5af59690170d4507c78621e520048955613170e0bb5c52dcbe07";
const PROGRAM_HASHES = {
  run_shield: "655b8fa9096b9d23aa8f3f722c80f776b6322831320206cbba6a1e84b00ffb00",
  run_transfer: "b0de7bf9e8d4cd6f7ec35fefe82ab931a28eb658612492f19b4e92caf1143e05",
  run_unshield: "39b598a71b10ebf9fc15c5ecefe36a9db30c2564f0bf286c9ece693f52e6ae06",
};
const MAX_AMOUNT = (1n << 64n) - 1n;
const MAX_TOTAL = (1n << 128n) - 1n;
const AMOUNT_FIELDS = new Set([
  "amount",
  "balance",
  "available",
  "value",
  "incoming_total",
  "outgoing_total",
]);
const IMAGE_UNAVAILABLE = "The pinned TzEL wallet image is unavailable. Install it separately.";
const NO_SIGNING = "Only the original TzEL signing device can authorize transactions.";
const NO_OPERATOR =
  "Funding and private transactions are unavailable until the Shadownet operator and funded round trip are verified.";
const PROVER_PRIVACY =
  "The hosted prover receives transaction witness data and can infer which notes at this address were spent.";
const SUBMISSION_UNKNOWN =
  "A previous TzEL submission is unresolved. Check its status before trying again.";
const DOCKER = promisify(execFile);

class TzelNativeError extends Error {}

function safeError(message) {
  return new TzelNativeError(message);
}

function sha256(data) {
  return createHash("sha256").update(data).digest("hex");
}

function hex(value, bytes) {
  return typeof value === "string" && value.length === bytes * 2 && /^[0-9a-f]+$/.test(value);
}

function paymentAddress(input) {
  const { d_j, auth_root, auth_pub_seed, nk_tag, ek_d, ek_v } = input ?? {};
  if (
    ![d_j, auth_root, auth_pub_seed, nk_tag].every(value => hex(value, 32)) ||
    ![ek_d, ek_v].every(value => hex(value, 1184))
  ) {
    throw safeError("Invalid TzEL payment address.");
  }
  return { d_j, auth_root, auth_pub_seed, nk_tag, ek_d, ek_v };
}

function amount(input) {
  if (
    typeof input !== "string" ||
    !/^[1-9][0-9]{0,19}$/.test(input) ||
    BigInt(input) > MAX_AMOUNT
  ) {
    throw safeError("Invalid TzEL amount.");
  }
  return input;
}

function parseAmounts(json) {
  return JSON.parse(json, (key, value, context) => {
    if (!AMOUNT_FIELDS.has(key) || typeof value !== "number") return value;
    const source = context?.source ?? (Number.isSafeInteger(value) ? String(value) : "");
    if (!/^[0-9]{1,39}$/.test(source))
      throw safeError("The TzEL wallet returned an invalid amount.");
    return BigInt(source);
  });
}

function exactAmount(input, max) {
  if (typeof input !== "bigint" || input < 0n || input > max) {
    throw safeError("The TzEL wallet returned an invalid amount.");
  }
  return input.toString();
}

function safeNumber(input) {
  if (!Number.isSafeInteger(input) || input < 0) {
    throw safeError("The TzEL wallet returned an invalid number.");
  }
  return input;
}

function submissionId(input) {
  if (typeof input !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(input)) {
    throw safeError("Invalid TzEL submission ID.");
  }
  return input;
}

function operationHash(input) {
  if (typeof input !== "string" || !/^o[1-9A-HJ-NP-Za-km-z]{50}$/.test(input)) {
    throw safeError("The TzEL wallet returned an invalid operation hash.");
  }
  return input;
}

function parseResult(stdout, command) {
  const result = parseAmounts(stdout.trim().split("\n").at(-1));
  if (result?.schema_version !== 1 || result.command !== command || !result.result) {
    throw safeError("The TzEL wallet returned an unexpected response.");
  }
  return result.result;
}

function parseSubmission(result) {
  const receipt = { state: "unknown" };
  if (result.submission_id != null) {
    receipt.submissionId = submissionId(result.submission_id);
    receipt.state = "pending";
  }
  if (result.operation_hash != null) {
    receipt.operationHash = operationHash(result.operation_hash);
    if (result.pending_dal === false) receipt.state = "submitted";
  }
  return receipt;
}

function parseSubmissionProgress(stderr) {
  for (const line of stderr.split("\n").reverse()) {
    try {
      const event = JSON.parse(line);
      if (
        event.event !== "phase" ||
        !["commitment_included", "operator_done"].includes(event.phase)
      ) {
        continue;
      }
      return parseSubmission({
        submission_id: event.detail.submission_id || null,
        operation_hash: event.detail.l1_op_hash ?? event.detail.operation_hash,
        pending_dal: event.phase !== "operator_done" || event.detail.attested !== true,
      });
    } catch {
      // The CLI writes human-readable progress alongside its structured events.
    }
  }
  return { state: "unknown" };
}

async function isExecutableFile(file) {
  try {
    const stat = await fs.stat(file);
    if (!stat.isFile()) return false;
    await fs.access(file, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function resolveDockerExecutable({
  platform = process.platform,
  env = process.env,
  home = env.HOME ?? os.homedir(),
  isExecutable = isExecutableFile,
} = {}) {
  if (platform === "win32") return "docker";
  const candidates = (env.PATH || "")
    .split(":")
    .filter(Boolean)
    .map(dir => path.posix.join(dir, "docker"));
  if (platform === "darwin") {
    candidates.push(
      ...(home ? [path.posix.join(home, ".docker", "bin", "docker")] : []),
      "/usr/local/bin/docker",
      "/opt/homebrew/bin/docker",
      "/Applications/Docker.app/Contents/Resources/bin/docker"
    );
  }
  const seen = new Set();
  for (const candidate of candidates) {
    if (seen.has(candidate)) continue;
    seen.add(candidate);
    if (await isExecutable(candidate)) return candidate;
  }
  return "docker";
}

/**
 * @typedef {{ directory?: string, network?: boolean, entry?: string, timeout?: number }} DockerRunOptions
 * @typedef {{
 *   exec?: (file: string, args: string[], options?: object) => Promise<{ stdout: string }>,
 *   platform?: NodeJS.Platform,
 *   env?: NodeJS.ProcessEnv,
 *   home?: string,
 *   isExecutable?: (file: string) => Promise<boolean>,
 * }} LocalDockerOptions
 * @param {LocalDockerOptions} [options]
 * @returns {Promise<(args: string[], options?: DockerRunOptions) => Promise<{stdout: string}>>}
 */
async function localDocker({
  exec = DOCKER,
  platform = process.platform,
  env: baseEnv = process.env,
  home = baseEnv.HOME ?? os.homedir(),
  isExecutable = isExecutableFile,
} = {}) {
  try {
    const dockerBin = await resolveDockerExecutable({
      platform,
      env: baseEnv,
      home,
      isExecutable,
    });
    const inspected = await exec(
      dockerBin,
      ["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"],
      {
        timeout: 5000,
        windowsHide: true,
        env: baseEnv,
      }
    );
    const host = inspected.stdout.trim();
    if (!/^(unix|npipe):\/\//.test(host)) throw safeError(IMAGE_UNAVAILABLE);
    const env = { ...baseEnv };
    delete env.DOCKER_HOST;
    delete env.DOCKER_CONTEXT;
    const docker = (args, timeout) =>
      exec(dockerBin, ["--host", host, ...args], {
        timeout,
        maxBuffer: 8 * 1024 * 1024,
        windowsHide: true,
        env,
      });
    await docker(["image", "inspect", "--format", "{{.Id}}", WALLET_IMAGE], 5000);
    const security = await docker(["info", "--format", "{{json .SecurityOptions}}"], 5000);
    const isRootless = JSON.parse(security.stdout).some(option => option.includes("name=rootless"));
    const nativeUser =
      platform === "linux" && process.getuid
        ? `${process.getuid()}:${process.getgid()}`
        : undefined;
    const directoryUsers = new Map();
    return async (
      args,
      { directory, network = false, entry = "tzel-wallet", timeout = 0 } = {}
    ) => {
      const mount = directory
        ? [
            "--mount",
            `type=bind,"source=${directory.replaceAll('"', '""')}",target=${WALLET_DIRECTORY}`,
          ]
        : [];
      const base = [
        "run",
        "--rm",
        "--pull",
        "never",
        "--read-only",
        "--cap-drop",
        "ALL",
        "--security-opt",
        "no-new-privileges",
        "--tmpfs",
        "/tmp:rw,nosuid,nodev,size=16m",
        ...mount,
      ];
      let user = nativeUser;
      if (directory && isRootless && nativeUser) {
        user = directoryUsers.get(directory);
        if (!user) {
          for (const candidate of new Set([nativeUser, "0:0"])) {
            try {
              await docker(
                [
                  ...base,
                  "--network",
                  "none",
                  "--user",
                  candidate,
                  "--entrypoint",
                  "/bin/sh",
                  WALLET_IMAGE,
                  "-eu",
                  "-c",
                  "test -r /maroni-tzel && test -w /maroni-tzel",
                ],
                60000
              );
              user = candidate;
              directoryUsers.set(directory, user);
              break;
            } catch (error) {
              if (error.code !== 1)
                throw safeError("Could not check the private TzEL wallet directory.");
            }
          }
          if (!user)
            throw safeError(
              "The local Docker service cannot write to the private TzEL wallet directory."
            );
        }
      }
      return docker(
        [
          ...base,
          ...(network ? [] : ["--network", "none"]),
          ...(user ? ["--user", user] : []),
          "--entrypoint",
          entry,
          WALLET_IMAGE,
          ...args,
        ],
        timeout
      );
    };
  } catch {
    throw safeError(IMAGE_UNAVAILABLE);
  }
}

async function verifyShadownet({ proving = false } = {}) {
  const checks = [
    ["https://rpc.shadownet.teztnets.com/chains/main/chain_id", "NetXsqzbfFenSTS"],
    [`${ROLLUP_URL}/global/smart_rollup_address`, ROLLUP_ADDRESS],
    [
      `${ROLLUP_URL}/global/block/head/durable/wasm_2_0_0/value?key=%2Ftzel%2Fv1%2Fstate%2Fauth_domain`,
      AUTH_DOMAIN,
    ],
  ];
  try {
    const fetchJson = async url => {
      const response = await fetch(url, { signal: AbortSignal.timeout(10000), redirect: "error" });
      if (!response.ok) throw safeError("Shadownet service unavailable.");
      return response.json();
    };
    await Promise.all(
      checks.map(async ([url, expected]) => {
        if ((await fetchJson(url)) !== expected) throw safeError("Wrong Shadownet deployment.");
      })
    );
    if (proving) {
      const { programs } = await fetchJson(`${PROVER_URL}/v1/programs`);
      if (
        !Array.isArray(programs) ||
        !Object.entries(PROGRAM_HASHES).every(([name, program_hash]) =>
          programs.some(program => program.name === name && program.program_hash === program_hash)
        )
      )
        throw safeError("Wrong Shadownet proving programs.");
    }
  } catch {
    throw safeError("Could not verify the Shadownet rollup. No transaction was started.");
  }
}

async function readFile(file) {
  try {
    const stat = await fs.lstat(file);
    if (!stat.isFile() || stat.size > 8 * 1024 * 1024)
      throw safeError("Invalid native wallet file.");
    return await fs.readFile(file);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

async function fileExists(file) {
  try {
    return (await fs.lstat(file)).isFile();
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

async function pathExists(file) {
  try {
    await fs.lstat(file);
    return true;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

async function syncDirectory(directory) {
  if (process.platform === "win32") return;
  const handle = await fs.open(directory, "r");
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

async function saveNew(file, data) {
  const handle = await fs.open(file, "wx", 0o600);
  try {
    await handle.writeFile(data);
    await handle.sync();
  } finally {
    await handle.close();
  }
  await syncDirectory(path.dirname(file));
}

async function replaceFile(file, data) {
  const next = `${file}.${randomUUID()}`;
  try {
    await saveNew(next, data);
    await fs.rename(next, file);
    await syncDirectory(path.dirname(file));
  } finally {
    await fs.rm(next, { force: true });
  }
}

function nativeProfile(data) {
  const profile = JSON.parse(data);
  if (
    profile.network !== "shadownet" ||
    profile.rollup_node_url !== ROLLUP_URL ||
    (profile.operator_url != null && profile.operator_url !== OPERATOR_URL) ||
    profile.rollup_address !== ROLLUP_ADDRESS ||
    profile.bridge_ticketer !== BRIDGE_TICKETER ||
    profile.dal_fee !== 100000 ||
    profile.operator_bearer_token != null
  ) {
    throw safeError("The native wallet profile does not match the pinned Shadownet profile.");
  }
  return profile;
}

function parsePreparedDeposit(result, amountMutez) {
  const hash = result.pubkey_hash;
  const params = result.params;
  if (
    !hex(hash, 32) ||
    result.bridge_contract !== BRIDGE_TICKETER ||
    result.entrypoint !== "mint" ||
    result.pending_saved !== true ||
    exactAmount(result.amount, MAX_AMOUNT) !== amountMutez ||
    params?.prim !== "Pair" ||
    !Array.isArray(params.args) ||
    params.args.length !== 2 ||
    params.args[0]?.bytes !== Buffer.from(`deposit:${hash}`, "ascii").toString("hex") ||
    params.args[1]?.string !== ROLLUP_ADDRESS
  ) {
    throw safeError("The TzEL wallet returned invalid Shadownet deposit parameters.");
  }
  return {
    bridgeContract: BRIDGE_TICKETER,
    entrypoint: "mint",
    poolHash: hash,
    amountMutez,
    params: { prim: "Pair", args: [{ bytes: params.args[0].bytes }, { string: ROLLUP_ADDRESS }] },
  };
}

function sanitizeViewStatus(stdout) {
  const status = parseAmounts(stdout);
  if (status.mode !== "view" || status.spend_status !== "unavailable_without_spend_key") {
    throw safeError("The native TzEL wallet returned invalid view-only data.");
  }
  const notes = (status.notes ?? []).map(note => {
    if (!hex(note.cm, 32)) throw safeError("The native TzEL wallet returned an invalid note.");
    return {
      index: safeNumber(note.index),
      addr_index: safeNumber(note.addr_index),
      cm: note.cm,
      value: JSON.rawJSON(exactAmount(note.value, MAX_AMOUNT)),
      memo: "",
    };
  });
  return JSON.stringify({
    mode: "view",
    spend_status: "unavailable_without_spend_key",
    scanned: safeNumber(status.scanned),
    tracked: safeNumber(status.tracked),
    incoming_total: JSON.rawJSON(exactAmount(status.incoming_total, MAX_TOTAL)),
    outgoing_total: JSON.rawJSON(exactAmount(status.outgoing_total, MAX_TOTAL)),
    ...(notes.length ? { notes } : {}),
  });
}

function parseViewMaterial(stdout) {
  const { mode, version, incoming_seed, addresses } = JSON.parse(stdout);
  if (mode !== "view" || version !== 1 || !hex(incoming_seed, 32) || !Array.isArray(addresses)) {
    throw safeError("The TzEL wallet returned invalid view-only recovery material.");
  }
  const publicAddresses = addresses.map(({ index, d_j, auth_root, auth_pub_seed, nk_tag }) => {
    if (![d_j, auth_root, auth_pub_seed, nk_tag].every(value => hex(value, 32))) {
      throw safeError("The TzEL wallet returned invalid view-only recovery material.");
    }
    return { index: safeNumber(index), d_j, auth_root, auth_pub_seed, nk_tag };
  });
  return JSON.stringify({ mode, version, incoming_seed, addresses: publicAddresses });
}

function createTzelNative({
  userData,
  safeStorage,
  getDocker = localDocker,
  checkNetwork = verifyShadownet,
}) {
  const root = path.join(userData, "tzel-native");
  const directory = path.join(root, "wallet");
  const wallet = path.join(directory, "wallet.json");
  const floor = path.join(directory, "wallet.json.xmss-floor");
  const profile = path.join(directory, "wallet.json.network.json");
  const marker = path.join(root, "original-device");
  const journal = path.join(root, "submission");
  let busy = false;
  let dockerRunner;
  const installedWallet = async () => {
    dockerRunner ??= getDocker().catch(error => {
      dockerRunner = undefined;
      throw error;
    });
    return dockerRunner;
  };

  const canBindDevice = () =>
    safeStorage.isEncryptionAvailable() &&
    safeStorage.getSelectedStorageBackend?.() !== "basic_text";

  const submissionAvailable = async () => {
    if (!PRIVATE_TRANSACTIONS_ENABLED) return false;
    const data = await readFile(profile);
    if (!data) return false;
    const { operator_url, operator_bearer_token } = nativeProfile(data);
    return (
      typeof operator_url === "string" &&
      operator_url.startsWith("https://") &&
      typeof operator_bearer_token === "string" &&
      operator_bearer_token.length > 0
    );
  };

  const signingIdentity = async () => {
    const floorFile = await readFile(floor);
    const profileFile = await readFile(profile);
    if (!floorFile || !profileFile) return null;
    const { wallet_fingerprint, addr_counter, wots_key_indices } = JSON.parse(floorFile);
    if (!hex(wallet_fingerprint, 32)) return null;
    nativeProfile(profileFile);
    const wots = Object.fromEntries(
      Object.entries(wots_key_indices).map(([index, next]) => [
        String(safeNumber(Number(index))),
        safeNumber(next),
      ])
    );
    return {
      version: 1,
      wallet: wallet_fingerprint,
      profile: sha256(profileFile),
      addressCount: safeNumber(addr_counter),
      wots,
    };
  };

  const canSign = async () => {
    try {
      const deviceMarker = await readFile(marker);
      if (!deviceMarker || !canBindDevice()) return false;
      const saved = JSON.parse(safeStorage.decryptString(deviceMarker));
      const current = await signingIdentity();
      return (
        current &&
        saved.version === current.version &&
        saved.wallet === current.wallet &&
        saved.profile === current.profile &&
        safeNumber(saved.addressCount) <= current.addressCount &&
        Object.entries(saved.wots).every(
          ([index, next]) => safeNumber(next) <= (current.wots[index] ?? 0)
        )
      );
    } catch {
      return false;
    }
  };

  const refreshSigningFloor = async () => {
    if (!(await canSign())) throw safeError(NO_SIGNING);
    const identity = await signingIdentity();
    await replaceFile(marker, safeStorage.encryptString(JSON.stringify(identity)));
  };

  const getReceipt = async () => {
    const saved = await readFile(journal);
    if (!saved) return undefined;
    try {
      const record = JSON.parse(saved);
      if (!["pending", "unknown", "submitted", "failed"].includes(record.state))
        return { state: "unknown" };
      return {
        state: record.state,
        ...(record.submissionId ? { submissionId: submissionId(record.submissionId) } : {}),
        ...(record.operationHash ? { operationHash: operationHash(record.operationHash) } : {}),
      };
    } catch {
      return { state: "unknown" };
    }
  };

  const saveReceipt = receipt => replaceFile(journal, JSON.stringify(receipt));

  const cli = async (command, args = [], network = false) => {
    const run = await installedWallet();
    try {
      const { stdout } = await run(
        [
          "--json",
          "--wallet",
          NATIVE_WALLET,
          ...(network ? ["--proving-service-url", PROVER_URL] : []),
          command,
          ...args,
        ],
        { directory, network }
      );
      return parseResult(stdout, command);
    } catch (error) {
      if (error instanceof TzelNativeError) throw error;
      if (["shield", "send", "unshield"].includes(command)) {
        return {
          receipt: parseSubmissionProgress(typeof error.stderr === "string" ? error.stderr : ""),
        };
      }
      if (typeof error.stderr === "string" && error.stderr.includes("Permission denied")) {
        throw safeError(
          "The local Docker service cannot write to the private TzEL wallet directory."
        );
      }
      throw safeError("The native TzEL wallet could not complete the request.");
    }
  };

  const readStatus = async () => {
    try {
      await installedWallet();
      if (!(await fileExists(wallet))) {
        return (await fileExists(marker))
          ? { state: "view-only", message: "The original wallet files are unavailable." }
          : { state: "uninitialized" };
      }
      const result = await cli("addresses");
      const addresses = result.addresses.map(item => ({
        index: safeNumber(item.index),
        address: paymentAddress(item.address),
        balance: exactAmount(item.balance, MAX_TOTAL),
        available: exactAmount(item.available, MAX_TOTAL),
        notes: safeNumber(item.notes),
      }));
      const submission = await getReceipt();
      const signing = await canSign();
      const canSubmit = signing && (await submissionAvailable());
      return {
        state: signing ? "ready" : "view-only",
        addresses,
        submissionAvailable: Boolean(canSubmit),
        ...(signing && !canSubmit ? { message: NO_OPERATOR } : {}),
        ...(submission ? { submission } : {}),
      };
    } catch (error) {
      return {
        state: "unavailable",
        message:
          error instanceof TzelNativeError
            ? error.message
            : "The native TzEL wallet or its data is unavailable.",
      };
    }
  };

  const exclusive = async action => {
    if (busy) throw safeError("The native TzEL wallet is already working.");
    busy = true;
    try {
      return await action();
    } finally {
      busy = false;
    }
  };

  const requireSigningDevice = async () => {
    if (!(await canSign())) throw safeError(NO_SIGNING);
  };

  const requireOperator = async () => {
    if (!(await submissionAvailable())) throw safeError(NO_OPERATOR);
  };

  const initialize = confirm =>
    exclusive(async () => {
      if ((await fileExists(wallet)) || (await fileExists(marker)) || (await fileExists(floor)))
        throw safeError(NO_SIGNING);
      if (!canBindDevice()) throw safeError("Unlock the system keychain to create a TzEL wallet.");
      const run = await installedWallet();
      await confirm(
        "Create a Shadownet TzEL wallet",
        "Only this signing device can authorize transactions. A restored copy can view balances."
      );
      await fs.mkdir(directory, { recursive: true, mode: 0o700 });
      const { stdout } = await run([OFFICIAL_PROFILE], { entry: "/bin/cat", timeout: 60000 });
      const readOnlyProfile = nativeProfile(stdout);
      delete readOnlyProfile.operator_url;
      const profileData = JSON.stringify(readOnlyProfile);
      const existingProfile = await readFile(profile);
      if (existingProfile && sha256(existingProfile) !== sha256(profileData)) {
        throw safeError("The native wallet profile does not match the pinned Shadownet profile.");
      }
      if (!existingProfile) await saveNew(profile, profileData);
      await cli("init");
      const identity = await signingIdentity();
      if (!identity) throw safeError("The native TzEL wallet did not create its signing state.");
      await saveNew(marker, safeStorage.encryptString(JSON.stringify(identity)));
      return readStatus();
    });

  const transact = (command, args, title, detail, confirm, recipientContent) =>
    exclusive(async () => {
      await requireSigningDevice();
      await requireOperator();
      if (["pending", "unknown"].includes((await getReceipt())?.state))
        throw safeError(SUBMISSION_UNKNOWN);
      await checkNetwork({ proving: true });
      await confirm(title, `${detail}\n${PROVER_PRIVACY}`);
      await requireSigningDevice();
      await requireOperator();
      const file = recipientContent ? `recipient-${randomUUID()}.json` : undefined;
      const localFile = file ? path.join(directory, file) : undefined;
      try {
        if (localFile) await saveNew(localFile, recipientContent);
        await saveReceipt({ state: "unknown" });
        try {
          const result = await cli(
            command,
            file ? [...args, "--to", `${WALLET_DIRECTORY}/${file}`] : args,
            true
          );
          const receipt = result.receipt ?? parseSubmission(result);
          await refreshSigningFloor();
          await saveReceipt(receipt);
          return receipt;
        } catch {
          return { state: "unknown" };
        }
      } finally {
        if (localFile) await fs.rm(localFile, { force: true });
      }
    });

  return {
    status: readStatus,
    initialize,
    receive: confirm =>
      exclusive(async () => {
        await requireSigningDevice();
        await confirm(
          "Create a TzEL receiving address",
          "A new receiving address will be added to this Shadownet wallet."
        );
        await requireSigningDevice();
        const result = await cli("receive");
        await refreshSigningFloor();
        return { index: safeNumber(result.index), address: paymentAddress(result.address) };
      }),
    sync: confirm =>
      exclusive(async () => {
        await requireSigningDevice();
        await checkNetwork();
        await confirm(
          "Sync Shadownet TzEL notes",
          "The native wallet will update its local notes and balances from Shadownet."
        );
        await requireSigningDevice();
        await cli("sync", [], true);
        await refreshSigningFloor();
        return readStatus();
      }),
    prepareDeposit: (input, confirm) =>
      exclusive(async () => {
        const value = amount(input?.amountMutez);
        await requireSigningDevice();
        await requireOperator();
        await checkNetwork();
        await confirm(
          "Prepare a Shadownet bridge deposit",
          `${value} mutez. You will review and sign the L1 transfer separately.`
        );
        await requireSigningDevice();
        const result = await cli("deposit", ["--prepare-only", "--amount", value], true);
        await refreshSigningFloor();
        return parsePreparedDeposit(result, value);
      }),
    shield: (input, confirm) => {
      if (!hex(input?.poolHash, 32)) throw safeError("Invalid TzEL deposit pool hash.");
      const value = input.amountMutez === undefined ? undefined : amount(input.amountMutez);
      return transact(
        "shield",
        ["--pubkey-hash", input.poolHash, ...(value ? ["--amount", value] : [])],
        "Shield from a Shadownet deposit",
        `${value ? `${value} mutez` : "Available pool balance after fees"}\nDeposit pool: ${input.poolHash}\nThe network sets the burn fee and the operator charges 100000 mutez.`,
        confirm
      );
    },
    send: (input, confirm) => {
      const recipient = paymentAddress(input?.recipient);
      const value = amount(input?.amountMutez);
      const content = JSON.stringify(recipient);
      return transact(
        "send",
        ["--amount", value, "--fee", "100000"],
        "Send a private Shadownet payment",
        `${value} mutez\nRecipient SHA-256 fingerprint: ${sha256(content)}\nFees: 100000 mutez burn and 100000 mutez operator fee.`,
        confirm,
        content
      );
    },
    unshield: (input, confirm) => {
      const value = amount(input?.amountMutez);
      const recipient = input?.recipient;
      if (
        typeof recipient !== "string" ||
        !/^(?:tz[123]|KT1)[1-9A-HJ-NP-Za-km-z]{33}$/.test(recipient)
      ) {
        throw safeError("Invalid Shadownet withdrawal address.");
      }
      return transact(
        "unshield",
        ["--amount", value, "--recipient", recipient, "--fee", "100000"],
        "Unshield to Shadownet",
        `${value} mutez\nRecipient: ${recipient}\nFees: 100000 mutez burn and 100000 mutez operator fee.`,
        confirm
      );
    },
    submissionStatus: input =>
      exclusive(async () => {
        await requireSigningDevice();
        await requireOperator();
        const requestedId = submissionId(input?.submissionId);
        await checkNetwork();
        const { submission } = await cli("status", ["--submission-id", requestedId], true);
        if (submission?.id !== requestedId || submission.rollup_address !== ROLLUP_ADDRESS)
          throw safeError("Invalid TzEL submission status.");
        const state =
          submission.status === "submitted_to_l1"
            ? "submitted"
            : submission.status === "failed"
              ? "failed"
              : "pending";
        const hash =
          submission.operation_hash == null ? undefined : operationHash(submission.operation_hash);
        const receipt = {
          state,
          submissionId: requestedId,
          ...(hash ? { operationHash: hash } : {}),
        };
        if ((await getReceipt())?.submissionId === requestedId) await saveReceipt(receipt);
        return receipt;
      }),
    exportViewStatus: confirm =>
      exclusive(async () => {
        if (!(await fileExists(wallet))) throw safeError("The native TzEL wallet is unavailable.");
        await checkNetwork();
        await confirm(
          "Export view-only TzEL status",
          "The exported file contains balances and note commitments. Keep it private."
        );
        const run = await installedWallet();
        const { stdout } = await run(
          [
            "-eu",
            "-c",
            [
              "umask 077",
              "tzel-wallet --wallet /maroni-tzel/wallet.json export-view --out /tmp/view-material.json >&2",
              "tzel-wallet --wallet /tmp/view.json watch init --material /tmp/view-material.json >&2",
              "cp /maroni-tzel/wallet.json.network.json /tmp/view.json.network.json",
              "tzel-wallet --wallet /tmp/view.json watch sync >&2",
              "tzel-wallet --wallet /tmp/view.json watch show",
            ].join("\n"),
          ],
          { directory, network: true, entry: "/bin/sh" }
        );
        return sanitizeViewStatus(stdout);
      }),
    exportViewMaterial: (confirm, chooseFile) =>
      exclusive(async () => {
        await requireSigningDevice();
        await confirm(
          "Export view-only TzEL recovery material",
          "This file can reveal incoming payment details. It cannot authorize spending. Keep it private."
        );
        const file = await chooseFile();
        if (!file) return;
        await requireSigningDevice();
        const run = await installedWallet();
        const { stdout } = await run(["--wallet", NATIVE_WALLET, "export-view"], { directory });
        await replaceFile(file, parseViewMaterial(stdout));
      }),
    clearLocalWallet: confirm =>
      exclusive(async () => {
        if (!(await pathExists(root))) return true;
        try {
          await confirm(
            "Delete local TzEL wallet data",
            "This permanently deletes local TzEL signing state on this computer. There is no spend-key backup, so any Shadownet testnet funds in this wallet will become unrecoverable."
          );
        } catch (error) {
          if (error instanceof TzelNativeError && error.message === "TzEL action canceled.") {
            return false;
          }
          throw error;
        }
        await fs.rm(root, { recursive: true, force: true });
        try {
          await syncDirectory(userData);
        } catch (error) {
          if (error.code !== "ENOENT") throw error;
        }
        return true;
      }),
  };
}

function registerTzelNative({ app, ipcMain, dialog, safeStorage, getWindow, appURL }) {
  const native = createTzelNative({ userData: app.getPath("userData"), safeStorage });
  const trusted = new URL(appURL);
  const isTrusted = event => {
    const contents = getWindow()?.webContents;
    if (!contents || event.sender !== contents || event.senderFrame !== contents.mainFrame)
      return false;
    try {
      const url = new URL(event.senderFrame.url);
      return (
        url.protocol === trusted.protocol &&
        url.host === trusted.host &&
        [trusted.pathname, "/"].includes(url.pathname)
      );
    } catch {
      return false;
    }
  };
  for (const method of [
    "status",
    "initialize",
    "receive",
    "sync",
    "prepareDeposit",
    "shield",
    "send",
    "unshield",
    "submissionStatus",
    "exportViewStatus",
    "exportViewMaterial",
    "clearLocalWallet",
  ]) {
    ipcMain.handle(`tzel-native:${method}`, async (event, input) => {
      if (!isTrusted(event))
        throw safeError("TzEL is available only in the Maroni desktop window.");
      const confirm = async (message, detail) => {
        if (!isTrusted(event)) throw safeError("The Maroni desktop window changed.");
        const { response } = await dialog.showMessageBox(getWindow(), {
          type: "warning",
          title: "Maroni TzEL",
          message,
          detail,
          buttons: ["Cancel", "Confirm"],
          defaultId: 0,
          cancelId: 0,
          noLink: true,
        });
        if (response !== 1 || !isTrusted(event)) throw safeError("TzEL action canceled.");
      };
      try {
        if (method === "exportViewMaterial") {
          return await native.exportViewMaterial(confirm, async () => {
            if (!isTrusted(event)) throw safeError("The Maroni desktop window changed.");
            const result = await dialog.showSaveDialog(getWindow(), {
              title: "Save TzEL view-only recovery material",
              defaultPath: "maroni-tzel-view-recovery.json",
              filters: [{ name: "JSON", extensions: ["json"] }],
            });
            if (result.canceled || !isTrusted(event)) return undefined;
            return result.filePath;
          });
        }
        if (
          ["initialize", "receive", "sync", "exportViewStatus", "clearLocalWallet"].includes(method)
        )
          return await native[method](confirm);
        return await native[method](input, confirm);
      } catch (error) {
        if (error instanceof TzelNativeError) throw error;
        throw safeError("The native TzEL wallet could not complete the request.");
      }
    });
  }
}

module.exports = { createTzelNative, localDocker, registerTzelNative };
