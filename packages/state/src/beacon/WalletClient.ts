import {
  BeaconErrorType,
  type BeaconMessageEnvelopeV3,
  BeaconMessageType,
  type BeaconRequestOutputMessage,
  type ResponseInputForRequest,
  StorageKey,
  type TransportType,
  WalletClient as WalletClientClass,
  type WalletResponseInputMessage,
  getSenderId,
} from "@ecadlabs/beacon-wallet";
import { type Persistor } from "redux-persist";

import { clearAllPersistedQueryCaches } from "../queries/persistence";

const hasBrowserStorage = () =>
  typeof window !== "undefined" && typeof window.localStorage !== "undefined";

const createWalletClient = (): WalletClientClass => {
  const selectedNode = localStorage.getItem(StorageKey.MATRIX_SELECTED_NODE);
  if (selectedNode?.endsWith(".papers.tech")) {
    localStorage.removeItem(StorageKey.MATRIX_SELECTED_NODE);
    localStorage.removeItem(StorageKey.MATRIX_PEER_ROOM_IDS);
    localStorage.removeItem(StorageKey.MATRIX_PRESERVED_STATE);
  }

  return new WalletClientClass({
    name: "Maroni",
    iconUrl: "",
    appUrl: "https://github.com/dvkam/maroni",
  });
};

class ManagedWalletClient {
  private instance: WalletClientClass | null = null;
  private initializedInstance: WalletClientClass | null = null;
  private pendingDestroy: Promise<void> | null = null;

  private getClient(): WalletClientClass {
    if (!hasBrowserStorage()) {
      return {} as unknown as WalletClientClass;
    }

    if (!this.instance) {
      this.instance = createWalletClient();
    }

    return this.instance;
  }

  private async waitForPendingDestroy(): Promise<void> {
    while (this.pendingDestroy) {
      await this.pendingDestroy.catch(() => {});
    }
  }

  get beaconId(): Promise<string> {
    return this.getClient().beaconId;
  }

  async init(): Promise<TransportType> {
    await this.waitForPendingDestroy();
    const client = this.getClient();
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
    const client = this.getClient();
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
  respond(
    message: WalletResponseInputMessage,
    request?: BeaconRequestOutputMessage
  ): Promise<void> {
    return request !== undefined
      ? this.getClient().respond(
          message as ResponseInputForRequest<BeaconRequestOutputMessage>,
          request
        )
      : this.getClient().respond(message);
  }

  async getPeers(): ReturnType<WalletClientClass["getPeers"]> {
    await this.waitForPendingDestroy();
    return this.getClient().getPeers();
  }

  async addPeer(
    ...args: Parameters<WalletClientClass["addPeer"]>
  ): ReturnType<WalletClientClass["addPeer"]> {
    await this.waitForPendingDestroy();
    return this.getClient().addPeer(...args);
  }

  async removePeer(
    ...args: Parameters<WalletClientClass["removePeer"]>
  ): ReturnType<WalletClientClass["removePeer"]> {
    await this.waitForPendingDestroy();
    return this.getClient().removePeer(...args);
  }
}

export const WalletClient = new ManagedWalletClient();

export const rejectUnsupportedBeaconV3Request = async (request: BeaconMessageEnvelopeV3) => {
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

export const logout = async (
  persistor: Persistor,
  keepLocalStorageKeys: readonly string[] = []
) => {
  try {
    await WalletClient.destroy();
  } catch {
    // Ignore destroy errors during logout
  }

  persistor.pause();
  const migrationCompleted = localStorage.getItem("migration_to_2_3_5_completed");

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
  if (migrationCompleted) {
    localStorage.setItem("migration_to_2_3_5_completed", "true");
  }

  await clearAllPersistedQueryCaches();

  window.location.replace("/");
};
