import {
  type SyntheticEvent,
  useEffect,
  useId,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";

import {
  DEFAULT_TZEL_DETECTION_URL,
  DEFAULT_TZEL_PROVER_URL,
  TZEL_ALLOWED_NETWORK,
  TZEL_DEFAULT_DAL_FEE_MUTEZ,
  TZEL_MIN_PROTOCOL_FEE_MUTEZ,
  TZEL_TESTNET_DISCLAIMER,
} from "../constants";
import {
  TZEL_MIN_PASSPHRASE_LENGTH,
  type TzelEncryptedSeed,
  decryptTzelSeed,
  encryptTzelSeed,
} from "../crypto";
import { TzelProverClient } from "../proverClient";
import { type TzelOperationKind } from "../types";
import { TzelVaultController } from "../vaultController";

export type TzelVaultCardProps = {
  networkName: string;
  proverUrl?: string;
  detectionServiceUrl?: string;
  controller?: TzelVaultController;
  allowSimulatedFallback?: boolean;
  encryptedSeed?: TzelEncryptedSeed | null;
  onEncryptedSeedChange?: (seed: TzelEncryptedSeed) => void;
  readPersistedEncryptedSeed?: () => TzelEncryptedSeed | null;
};

const MUTEZ_PER_TEZ = 1_000_000n;

export const formatMutezAsTez = (mutez: bigint): string => {
  const whole = mutez / MUTEZ_PER_TEZ;
  const fraction = (mutez % MUTEZ_PER_TEZ).toString().padStart(6, "0").replace(/0+$/, "");
  return fraction ? `${whole.toString()}.${fraction} XTZ` : `${whole.toString()} XTZ`;
};

export const parseTezToMutez = (raw: string): bigint | null => {
  const trimmed = raw.trim();
  if (!/^\d+(?:\.\d{1,6})?$/.test(trimmed)) {
    return null;
  }
  const [wholePart, fracPart = ""] = trimmed.split(".");
  const paddedFrac = fracPart.padEnd(6, "0");
  return BigInt(wholePart!) * MUTEZ_PER_TEZ + BigInt(paddedFrac);
};

const truncateAddress = (address: string): string =>
  address.length > 22 ? `${address.slice(0, 12)}...${address.slice(-8)}` : address;

export const TzelVaultCard = ({
  networkName,
  proverUrl = DEFAULT_TZEL_PROVER_URL,
  detectionServiceUrl = DEFAULT_TZEL_DETECTION_URL,
  controller: externalController,
  allowSimulatedFallback = false,
  encryptedSeed = null,
  onEncryptedSeedChange,
  readPersistedEncryptedSeed,
}: TzelVaultCardProps) => {
  const idPrefix = useId();
  const [activeTab, setActiveTab] = useState<TzelOperationKind>("shield");
  const [amountInput, setAmountInput] = useState("");
  const [recipientInput, setRecipientInput] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [passphraseInput, setPassphraseInput] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);

  const [endpointError, setEndpointError] = useState<string | null>(null);

  const controller = useMemo(
    () =>
      externalController ??
      new TzelVaultController({
        network: networkName,
        proverClient: new TzelProverClient({
          proverUrl: DEFAULT_TZEL_PROVER_URL,
          detectionServiceUrl: DEFAULT_TZEL_DETECTION_URL,
          allowSimulatedFallback,
        }),
      }),
    [externalController, networkName, allowSimulatedFallback]
  );

  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot);

  useEffect(() => {
    controller.setNetwork(networkName);
  }, [controller, networkName]);

  useEffect(() => {
    try {
      controller.setEndpoints(proverUrl, detectionServiceUrl);
      setEndpointError(null);
    } catch (error) {
      setEndpointError(error instanceof Error ? error.message : String(error));
    }
  }, [controller, proverUrl, detectionServiceUrl]);

  useEffect(() => {
    if (
      externalController &&
      networkName.toLowerCase() === TZEL_ALLOWED_NETWORK &&
      !snapshot.initialized
    ) {
      void controller.initialize();
    }
  }, [controller, externalController, networkName, snapshot.initialized]);

  const handleUnlockOrCreate = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setUnlockError(null);
    setUnlocking(true);
    try {
      let seed: Uint8Array;
      let activeEncryptedSeed = encryptedSeed;
      if (!activeEncryptedSeed && readPersistedEncryptedSeed) {
        const synced = readPersistedEncryptedSeed();
        if (synced) {
          onEncryptedSeedChange?.(synced);
          setUnlockError(
            "A vault was already created in another tab. Enter its passphrase to unlock."
          );
          return;
        }
      }
      if (activeEncryptedSeed) {
        seed = await decryptTzelSeed(activeEncryptedSeed, passphraseInput);
      } else {
        if (passphraseInput.length < TZEL_MIN_PASSPHRASE_LENGTH) {
          setUnlockError(
            `Vault passphrase must be at least ${TZEL_MIN_PASSPHRASE_LENGTH} characters.`
          );
          return;
        }
        const createSeed = async (): Promise<Uint8Array | null> => {
          const raced = readPersistedEncryptedSeed?.() ?? null;
          if (raced) {
            onEncryptedSeedChange?.(raced);
            setUnlockError(
              "A vault was already created in another tab. Enter its passphrase to unlock."
            );
            return null;
          }
          const fresh = new Uint8Array(32);
          globalThis.crypto.getRandomValues(fresh);
          const encrypted = await encryptTzelSeed(fresh, passphraseInput);
          onEncryptedSeedChange?.(encrypted);
          return fresh;
        };
        const webLocks =
          typeof navigator !== "undefined" && "locks" in navigator ? navigator.locks : undefined;
        const created =
          webLocks && typeof webLocks.request === "function"
            ? await webLocks.request("maroni-tzel-seed-create", createSeed)
            : await createSeed();
        if (!created) {
          return;
        }
        seed = created;
        activeEncryptedSeed = null;
      }
      await controller.initialize(seed, { restoredFromBackup: Boolean(activeEncryptedSeed) });
      setPassphraseInput("");
    } catch (error) {
      setUnlockError(error instanceof Error ? error.message : String(error));
    } finally {
      setUnlocking(false);
    }
  };

  useEffect(() => {
    if (!externalController) {
      return () => controller.dispose();
    }
    return undefined;
  }, [controller, externalController]);

  const isShadownet = networkName.toLowerCase() === TZEL_ALLOWED_NETWORK;
  const isProving =
    snapshot.proverProgress.stage === "authorizing_wots" ||
    snapshot.proverProgress.stage === "submitting_job" ||
    snapshot.proverProgress.stage === "proving_stark" ||
    snapshot.proverProgress.stage === "posting_dal";

  const wotsState = snapshot.wotsState;
  const wotsScaleX = wotsState ? Math.min(1, Math.max(0, wotsState.consumedRatio)) : 0;
  const proverScaleX = Math.min(1, Math.max(0, snapshot.proverProgress.percent / 100));

  const handleCopyAddress = async () => {
    if (!snapshot.activeAddress) {
      return;
    }
    try {
      await globalThis.navigator.clipboard.writeText(snapshot.activeAddress.address);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  const handleScanNotes = async () => {
    setFormError(null);
    setScanning(true);
    try {
      await controller.scanNotes();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : String(error));
    } finally {
      setScanning(false);
    }
  };

  const handleReconcile = async () => {
    setFormError(null);
    try {
      await controller.reconcileAfterRestore();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : String(error));
    }
  };

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const amountMutez = parseTezToMutez(amountInput);
    if (amountMutez === null || amountMutez <= 0n) {
      setFormError("Enter a valid positive amount in XTZ (up to 6 decimal places).");
      return;
    }

    try {
      if (activeTab === "shield") {
        await controller.shield({ amountMutez });
      } else if (activeTab === "transfer") {
        if (!recipientInput.trim()) {
          setFormError("Enter a diversified TzEL recipient address.");
          return;
        }
        await controller.privateSend({ recipient: recipientInput.trim(), amountMutez });
      } else {
        if (!recipientInput.trim()) {
          setFormError("Enter a transparent Tezos recipient address.");
          return;
        }
        await controller.unshield({ recipient: recipientInput.trim(), amountMutez });
      }
      setAmountInput("");
      setRecipientInput("");
    } catch (error) {
      setFormError(error instanceof Error ? error.message : String(error));
    }
  };

  if (!isShadownet) {
    return (
      <section
        aria-label="Private PQ Vault (Experimental, Shadownet)"
        className="maroni-tzel-card"
        data-testid="tzel-vault-card-blocked"
      >
        <div className="maroni-tzel-header">
          <h3 className="maroni-tzel-title">Private PQ Vault (Experimental, Shadownet)</h3>
          <span className="maroni-tzel-badge">Shadownet Only</span>
        </div>
        <div className="maroni-tzel-banner" role="alert">
          Switch to Shadownet to use the experimental TzEL post-quantum vault. Mainnet is disabled.
        </div>
      </section>
    );
  }

  if (!externalController && !snapshot.initialized) {
    return (
      <section
        aria-label="Private PQ Vault (Experimental, Shadownet)"
        className="maroni-tzel-card"
        data-testid="tzel-vault-card"
      >
        <div className="maroni-tzel-header">
          <h3 className="maroni-tzel-title">Private PQ Vault (Experimental, Shadownet)</h3>
          <span className="maroni-tzel-badge">Locked</span>
        </div>

        <div className="maroni-tzel-banner" role="note" data-testid="tzel-testnet-banner">
          {TZEL_TESTNET_DISCLAIMER}
        </div>

        <form className="maroni-tzel-form" onSubmit={event => void handleUnlockOrCreate(event)}>
          <div className="maroni-tzel-field">
            <label className="maroni-tzel-label" htmlFor={`${idPrefix}-passphrase`}>
              {encryptedSeed ? "Vault Passphrase" : "Create Vault Passphrase"}
            </label>
            <input
              autoComplete={encryptedSeed ? "current-password" : "new-password"}
              className="maroni-tzel-input"
              data-testid="tzel-vault-passphrase"
              data-umami-control="TzEL Vault Passphrase"
              disabled={unlocking}
              id={`${idPrefix}-passphrase`}
              onChange={event => setPassphraseInput(event.target.value)}
              placeholder={
                encryptedSeed
                  ? "Enter vault passphrase to decrypt seed"
                  : `At least ${TZEL_MIN_PASSPHRASE_LENGTH} characters (encrypted in wallet backups)`
              }
              type="password"
              value={passphraseInput}
            />
          </div>
          {unlockError && (
            <div className="maroni-tzel-error" data-testid="tzel-unlock-error" role="alert">
              {unlockError}
            </div>
          )}
          <div className="maroni-tzel-actions">
            <button
              className="maroni-tzel-button maroni-tzel-button--primary"
              data-testid="tzel-vault-unlock"
              data-umami-control="Unlock TzEL Vault"
              disabled={unlocking}
              type="submit"
            >
              {unlocking
                ? "Deriving key..."
                : encryptedSeed
                  ? "Unlock Private PQ Vault"
                  : "Create & Unlock Vault"}
            </button>
          </div>
        </form>
      </section>
    );
  }

  return (
    <section
      aria-label="Private PQ Vault (Experimental, Shadownet)"
      className="maroni-tzel-card"
      data-testid="tzel-vault-card"
    >
      <div className="maroni-tzel-header">
        <h3 className="maroni-tzel-title">Private PQ Vault (Experimental, Shadownet)</h3>
        <div className="maroni-tzel-inline-actions">
          <span className="maroni-tzel-badge">
            {snapshot.cryptoMode === "wasm" ? "PQ WASM" : "PQ Labs"}
          </span>
          {!externalController && (
            <button
              className="maroni-tzel-button maroni-tzel-button--compact"
              data-testid="tzel-vault-lock"
              data-umami-control="Lock TzEL Vault"
              disabled={isProving}
              onClick={() => controller.lock()}
              type="button"
            >
              Lock
            </button>
          )}
        </div>
      </div>

      <div className="maroni-tzel-banner" role="note" data-testid="tzel-testnet-banner">
        {TZEL_TESTNET_DISCLAIMER}
      </div>

      <div className="maroni-tzel-balance-row">
        <span className="maroni-tzel-balance" data-testid="tzel-balance">
          {formatMutezAsTez(snapshot.balanceMutez)}
        </span>
        <span className="maroni-tzel-subtext">
          {snapshot.unspentNoteCount} {snapshot.unspentNoteCount === 1 ? "note" : "notes"}
        </span>
      </div>

      {snapshot.activeAddress && (
        <div className="maroni-tzel-address-row">
          <span
            className="maroni-tzel-address"
            data-testid="tzel-active-address"
            title={snapshot.activeAddress.address}
          >
            {truncateAddress(snapshot.activeAddress.address)}
          </span>
          <div className="maroni-tzel-inline-actions">
            <button
              className="maroni-tzel-button maroni-tzel-button--compact"
              data-umami-control="Copy TzEL Address"
              onClick={() => void handleCopyAddress()}
              type="button"
            >
              {copied ? "Copied" : "Copy"}
            </button>
            <button
              className="maroni-tzel-button maroni-tzel-button--compact"
              data-umami-control="Rotate TzEL Address"
              disabled={isProving}
              onClick={() => void controller.rotateDiversifiedAddress()}
              type="button"
            >
              Rotate
            </button>
            <button
              className="maroni-tzel-button maroni-tzel-button--compact"
              data-umami-control="Scan TzEL Notes"
              disabled={scanning || isProving}
              onClick={() => void handleScanNotes()}
              type="button"
            >
              {scanning ? "Scanning..." : "Scan"}
            </button>
          </div>
        </div>
      )}

      {wotsState && (
        <div className="maroni-tzel-wots" data-testid="tzel-wots-status">
          <div className="maroni-tzel-wots-row">
            <span>WOTS+ one-time keys</span>
            <span>
              {wotsState.nextIndex.toLocaleString("en-US")} /{" "}
              {wotsState.maxKeys.toLocaleString("en-US")}
            </span>
          </div>
          <div
            aria-label="WOTS+ one-time key usage"
            aria-valuemax={wotsState.maxKeys}
            aria-valuemin={0}
            aria-valuenow={wotsState.nextIndex}
            className="maroni-tzel-meter"
            role="progressbar"
          >
            <div
              className="maroni-tzel-meter-fill"
              style={{ transform: `scaleX(${wotsScaleX})` }}
            />
          </div>
          {wotsState.requiresRollupScan && (
            <div className="maroni-tzel-error" role="alert">
              Backup restore detected. Signing is locked until rollup state scan completes.
              <div style={{ marginTop: "8px" }}>
                <button
                  className="maroni-tzel-button maroni-tzel-button--compact"
                  data-umami-control="Reconcile TzEL Rollup State"
                  onClick={() => void handleReconcile()}
                  type="button"
                >
                  Scan Rollup &amp; Unlock
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <div aria-label="TzEL vault actions" className="maroni-tzel-tabs" role="tablist">
        {(
          [
            ["shield", "Shield"],
            ["transfer", "Private Send"],
            ["unshield", "Unshield"],
          ] as const
        ).map(([kind, label]) => (
          <button
            key={kind}
            aria-selected={activeTab === kind}
            className="maroni-tzel-tab"
            data-umami-control={`TzEL ${label} Tab`}
            onClick={() => {
              setActiveTab(kind);
              setFormError(null);
            }}
            role="tab"
            type="button"
          >
            {label}
          </button>
        ))}
      </div>

      <form className="maroni-tzel-form" onSubmit={event => void handleSubmit(event)}>
        {activeTab !== "shield" && (
          <div className="maroni-tzel-field">
            <label className="maroni-tzel-label" htmlFor={`${idPrefix}-recipient`}>
              {activeTab === "transfer"
                ? "Private Recipient (tzel1...)"
                : "Tezos Recipient (tz...)"}
            </label>
            <input
              aria-label={activeTab === "transfer" ? "Private Recipient" : "Tezos Recipient"}
              className="maroni-tzel-input"
              data-umami-control="TzEL Recipient Input"
              disabled={isProving}
              id={`${idPrefix}-recipient`}
              onChange={event => setRecipientInput(event.target.value)}
              placeholder={activeTab === "transfer" ? "tzel1..." : "tz1..."}
              type="text"
              value={recipientInput}
            />
          </div>
        )}

        <div className="maroni-tzel-field">
          <label className="maroni-tzel-label" htmlFor={`${idPrefix}-amount`}>
            Amount (XTZ)
          </label>
          <input
            aria-label="TzEL Amount"
            className="maroni-tzel-input"
            data-umami-control="TzEL Amount Input"
            disabled={isProving}
            id={`${idPrefix}-amount`}
            inputMode="decimal"
            onChange={event => setAmountInput(event.target.value)}
            placeholder="0.5"
            type="text"
            value={amountInput}
          />
        </div>

        <div className="maroni-tzel-fee-note">
          Protocol burn: {formatMutezAsTez(TZEL_MIN_PROTOCOL_FEE_MUTEZ)} + DAL fee note:{" "}
          {formatMutezAsTez(TZEL_DEFAULT_DAL_FEE_MUTEZ)} (delegated prover)
        </div>

        <button
          className="maroni-tzel-button maroni-tzel-button--primary"
          data-umami-control={
            activeTab === "shield"
              ? "Submit TzEL Shield"
              : activeTab === "transfer"
                ? "Submit TzEL Private Send"
                : "Submit TzEL Unshield"
          }
          disabled={isProving || Boolean(wotsState?.requiresRollupScan && activeTab !== "shield")}
          type="submit"
        >
          {activeTab === "shield"
            ? "Shield to PQ Vault"
            : activeTab === "transfer"
              ? "Send Privately"
              : "Unshield to L1"}
        </button>
      </form>

      {snapshot.proverProgress.stage !== "idle" && (
        <div
          aria-live="polite"
          className="maroni-tzel-progress"
          data-testid="tzel-prover-progress"
          role="status"
        >
          <div className="maroni-tzel-progress-header">
            <span>{snapshot.proverProgress.message}</span>
            <span>{snapshot.proverProgress.percent}%</span>
          </div>
          <div
            aria-label="Delegated prover progress"
            aria-valuemax={100}
            aria-valuemin={0}
            aria-valuenow={snapshot.proverProgress.percent}
            className="maroni-tzel-meter"
            role="progressbar"
          >
            <div
              className="maroni-tzel-meter-fill"
              style={{ transform: `scaleX(${proverScaleX})` }}
            />
          </div>
          {isProving && (
            <button
              className="maroni-tzel-button maroni-tzel-button--compact"
              data-umami-control="Cancel TzEL Proof"
              onClick={() => controller.cancelActiveProof()}
              type="button"
            >
              Cancel Proof
            </button>
          )}
          {snapshot.proverProgress.stage === "confirmed" &&
            snapshot.proverProgress.operationHash && (
              <div className="maroni-tzel-success">
                Op: {truncateAddress(snapshot.proverProgress.operationHash)}
              </div>
            )}
        </div>
      )}

      {endpointError && (
        <div className="maroni-tzel-error" data-testid="tzel-endpoint-error" role="alert">
          {endpointError} Using default Shadownet endpoints until updated in Labs settings.
        </div>
      )}

      {formError && (
        <div className="maroni-tzel-error" data-testid="tzel-error" role="alert">
          {formError}
        </div>
      )}
    </section>
  );
};
