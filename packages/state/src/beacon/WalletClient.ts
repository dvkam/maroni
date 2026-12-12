import type {
  BeaconMessageEnvelopeV3,
  BeaconRequestOutputMessage,
  ResponseInputForRequest,
  TransportType,
  WalletClient as WalletClientClass,
  WalletResponseInputMessage,
} from "@ecadlabs/beacon-wallet";

import { clearAllPersistedQueryCaches } from "../queries/persistence";
import { removePasskeyUnlock } from "../utils/passkeyUnlockStorage";

const hasBrowserStorage = () =>
  typeof window !== "undefined" && typeof window.localStorage !== "undefined";

// Mirrors StorageKey.TRANSPORT_*_PEERS_WALLET. Hardcoded because importing the enum would
// pull the Beacon SDK into the main bundle; WalletClient.test.ts asserts they stay in sync.
export const BEACON_PEER_STORAGE_KEYS = [
  "beacon:communication-peers-wallet",
  "beacon:postmessage-peers-wallet",
  "beacon:walletconnect-peers-wallet",
] as const;

const EMPTY_STORED_VALUES = new Set(["", "null", "undefined", "[]"]);

/**
 * Whether the Beacon SDK has persisted any paired dApp peer.
 *
 * Without a peer nobody can message this wallet, so the relay connection (node discovery,
 * login and long-poll sync) can wait until a pairing starts. Unreadable or unexpected stored
 * values count as "has peers" so that an existing pairing is never left unattended.
 */
export const hasStoredBeaconPeers = (): boolean => {
  if (!hasBrowserStorage()) {
    return false;
  }
  return BEACON_PEER_STORAGE_KEYS.some(key => {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null || EMPTY_STORED_VALUES.has(raw.trim())) {
        return false;
      }
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.length > 0 : parsed !== null && parsed !== undefined;
    } catch {
      return true;
    }
  });
};

const createWalletClient = async (): Promise<WalletClientClass> => {
  const { StorageKey, WalletClient: WalletClientCtor } = await import("@ecadlabs/beacon-wallet");
  const selectedNode = localStorage.getItem(StorageKey.MATRIX_SELECTED_NODE);
  if (selectedNode?.endsWith(".papers.tech")) {
    localStorage.removeItem(StorageKey.MATRIX_SELECTED_NODE);
    localStorage.removeItem(StorageKey.MATRIX_PEER_ROOM_IDS);
    localStorage.removeItem(StorageKey.MATRIX_PRESERVED_STATE);
  }

  return new WalletClientCtor({
    name: "Maroni",
    iconUrl: "",
    appUrl: "https://github.com/dvkam/maroni",
  });
};

class ManagedWalletClient {
  private instance: WalletClientClass | null = null;
  private instancePromise: Promise<WalletClientClass> | null = null;
  private initializedInstance: WalletClientClass | null = null;
  private pendingDestroy: Promise<void> | null = null;
  private lazyStart: (() => Promise<void>) | undefined;

  /**
   * Lets a host that delays init()/connect() until a peer exists make the operations that need
   * a live transport (pairing, removing peers) start it on demand. Hosts that never
   * register one (desktop) keep the eager behaviour. Returns the unregister function.
   */
  registerLazyStart(start: () => Promise<void>): () => void {
    this.lazyStart = start;
    return () => {
      if (this.lazyStart === start) {
        this.lazyStart = undefined;
      }
    };
  }

  private async ensureStarted(): Promise<void> {
    await this.lazyStart?.();
  }

  private async getClient(): Promise<WalletClientClass> {
    if (!hasBrowserStorage()) {
      throw new Error("Beacon WalletClient requires browser localStorage");
    }

    if (this.instance) {
      return this.instance;
    }

    this.instancePromise ??= createWalletClient().then(client => {
      this.instance = client;
      this.instancePromise = null;
      return client;
    });

    return this.instancePromise;
  }

  private async waitForPendingDestroy(): Promise<void> {
    while (this.pendingDestroy) {
      await this.pendingDestroy.catch(() => {});
    }
  }

  get beaconId(): Promise<string> {
    return this.getClient().then(async client => client.beaconId);
  }

  async init(): Promise<TransportType> {
    await this.waitForPendingDestroy();
    const client = await this.getClient();
    const transportType = await client.init();
    if (this.instance === client) {
      this.initializedInstance = client;
    }
    return transportType;
  }

  async connect(
    ...args: Parameters<WalletClientClass["connect"]>
  ): ReturnType<WalletClientClass["connect"]> {
    await this.waitForPendingDestroy();
    const client = await this.getClient();
    if (this.initializedInstance !== client) {
      await client.init();
      if (this.instance !== client) {
        return;
      }
      this.initializedInstance = client;
    }
    return client.connect(...args);
  }

  async destroy(): Promise<void> {
    const client = this.instance;
    this.instance = null;
    this.instancePromise = null;
    this.initializedInstance = null;

    if (!client) {
      if (this.pendingDestroy) {
        await this.pendingDestroy;
      }
      return;
    }

    const previousDestroy = this.pendingDestroy;
    const destruction = (async () => {
      if (previousDestroy) {
        await previousDestroy.catch(() => {});
      }
      await client.destroy();
    })();

    this.pendingDestroy = destruction;
    try {
      await destruction;
    } finally {
      if (this.pendingDestroy === destruction) {
        this.pendingDestroy = null;
      }
    }
  }

  respond<T extends BeaconRequestOutputMessage>(
    message: ResponseInputForRequest<T>,
    request?: T
  ): Promise<void>;
  respond(message: WalletResponseInputMessage): Promise<void>;
  async respond<T extends BeaconRequestOutputMessage>(
    message: ResponseInputForRequest<T> & WalletResponseInputMessage,
    request?: T
  ): Promise<void> {
    const client = await this.getClient();
    return request !== undefined ? client.respond(message, request) : client.respond(message);
  }

  async getPeers(): ReturnType<WalletClientClass["getPeers"]> {
    await this.waitForPendingDestroy();
    if (this.lazyStart && !this.initializedInstance && !hasStoredBeaconPeers()) {
      // Never started and nothing paired: there is nothing to list, so don't open the relay.
      return [];
    }
    // No ensureStarted(): before init() the SDK reads the stored peers, so listing neither
    // opens the relay nor waits for a start that is still pending (or failed).
    const client = await this.getClient();
    return client.getPeers();
  }

  /**
   * What each connected dApp was granted when it connected: account, network and scopes.
   * Read from storage like the peers, so it neither opens the relay nor waits for a start.
   */
  async getPermissions(): ReturnType<WalletClientClass["getPermissions"]> {
    await this.waitForPendingDestroy();
    const client = await this.getClient();
    return client.getPermissions();
  }

  /**
   * Removes one grant of a dApp: the permission for one account and network. The dApp stays
   * connected with its other grants. Only storage changes, so the relay is not needed.
   */
  async removePermission(
    ...args: Parameters<WalletClientClass["removePermission"]>
  ): ReturnType<WalletClientClass["removePermission"]> {
    await this.waitForPendingDestroy();
    const client = await this.getClient();
    return client.removePermission(...args);
  }

  async addPeer(
    ...args: Parameters<WalletClientClass["addPeer"]>
  ): ReturnType<WalletClientClass["addPeer"]> {
    await this.waitForPendingDestroy();
    await this.ensureStarted();
    const client = await this.getClient();
    return client.addPeer(...args);
  }

  async removePeer(
    ...args: Parameters<WalletClientClass["removePeer"]>
  ): ReturnType<WalletClientClass["removePeer"]> {
    await this.waitForPendingDestroy();
    await this.ensureStarted();
    const client = await this.getClient();
    return client.removePeer(...args);
  }
}

export const WalletClient = new ManagedWalletClient();

export const rejectUnsupportedBeaconV3Request = async (request: BeaconMessageEnvelopeV3) => {
  const { BeaconErrorType, BeaconMessageType, getSenderId } =
    await import("@ecadlabs/beacon-wallet");
  const message = {
    type: BeaconMessageType.Error,
    errorType: BeaconErrorType.UNKNOWN_ERROR,
  };

  await WalletClient.respond({
    id: request.id,
    version: "3",
    senderId: await getSenderId(await WalletClient.beaconId),
    message,
  });
};

/**
 * Removes the wallet from this page's storage and reloads the page.
 *
 * `clearOutsideThePage` runs last before the reload, for what the app keeps where the page cannot
 * reach (the desktop app's main process). The persistor is paused by then, so nothing writes the
 * wallet back. The page reloads whatever it does: a page whose wallet is half removed and saves
 * nothing must not stay in use. A rejection still reaches the caller.
 */
export const logout = async (
  persistor: { pause: () => void },
  keepLocalStorageKeys: readonly string[] = [],
  clearOutsideThePage?: () => Promise<void>
) => {
  // First, and whatever a caller keeps: passkey unlock opens the wallet that is removed here.
  // Its generation marker goes with the rest of localStorage below.
  removePasskeyUnlock();
  try {
    await WalletClient.destroy();
  } catch {
    // Ignore destroy errors during logout
  }

  persistor.pause();

  if (keepLocalStorageKeys.length === 0) {
    localStorage.clear();
  } else {
    for (const key of Object.keys(localStorage)) {
      if (!keepLocalStorageKeys.includes(key)) {
        localStorage.removeItem(key);
      }
    }
  }
  sessionStorage.clear();

  await clearAllPersistedQueryCaches();

  try {
    await clearOutsideThePage?.();
  } finally {
    window.location.replace("/");
  }
};
