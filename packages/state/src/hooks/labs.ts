import { type Network, SHADOWNET } from "@maroni/tezos";

import { useSelectedNetwork } from "./network";
import { useAppDispatch } from "./useAppDispatch";
import { useAppSelector } from "./useAppSelector";
import { type PersistedTzelEncryptedSeed, labsActions } from "../slices/labs";

export const isCanonicalShadownet = (network: Network): boolean =>
  network.name.toLowerCase() === SHADOWNET.name && network.rpcUrl === SHADOWNET.rpcUrl;

export const useLabsSettings = () => useAppSelector(state => state.labs);

export const useIsTzelActive = () => {
  const { tzelEnabled } = useLabsSettings();
  const network = useSelectedNetwork();
  return tzelEnabled && isCanonicalShadownet(network);
};

export const useSetTzelEnabled = () => {
  const dispatch = useAppDispatch();
  return (enabled: boolean) => {
    dispatch(labsActions.setTzelEnabled(enabled));
  };
};

export const useSetTzelEndpoints = () => {
  const dispatch = useAppDispatch();
  return (proverUrl: string, detectionUrl: string) => {
    dispatch(labsActions.setTzelEndpoints({ proverUrl, detectionUrl }));
  };
};

export const useSetTzelEncryptedSeed = () => {
  const dispatch = useAppDispatch();
  return (encryptedSeed: PersistedTzelEncryptedSeed | null) => {
    dispatch(labsActions.setTzelEncryptedSeed(encryptedSeed));
  };
};

const isPersistedTzelEncryptedSeed = (value: unknown): value is PersistedTzelEncryptedSeed => {
  if (!value || typeof value !== "object") {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    candidate["version"] === 1 &&
    candidate["kdf"] === "pbkdf2-sha256" &&
    typeof candidate["iterations"] === "number" &&
    typeof candidate["saltHex"] === "string" &&
    typeof candidate["ivHex"] === "string" &&
    typeof candidate["ciphertextHex"] === "string"
  );
};

export const readPersistedTzelEncryptedSeed = (): PersistedTzelEncryptedSeed | null => {
  try {
    if (typeof globalThis.localStorage === "undefined") {
      return null;
    }
    const rawRoot = globalThis.localStorage.getItem("persist:root");
    if (!rawRoot) {
      return null;
    }
    const parsedRoot: unknown = JSON.parse(rawRoot);
    if (!parsedRoot || typeof parsedRoot !== "object" || !("labs" in parsedRoot)) {
      return null;
    }
    const rawLabs = (parsedRoot as { labs?: unknown }).labs;
    if (typeof rawLabs !== "string") {
      return null;
    }
    const parsedLabs: unknown = JSON.parse(rawLabs);
    if (!parsedLabs || typeof parsedLabs !== "object" || !("tzelEncryptedSeed" in parsedLabs)) {
      return null;
    }
    const seed = (parsedLabs as { tzelEncryptedSeed?: unknown }).tzelEncryptedSeed;
    return isPersistedTzelEncryptedSeed(seed) ? seed : null;
  } catch {
    return null;
  }
};
