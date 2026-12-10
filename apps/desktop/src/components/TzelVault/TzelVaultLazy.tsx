import "@maroni/tzel/styles.css";
import { formatMutezAsTez, parseTezToMutez } from "@maroni/tzel";
import { TzelWatchView } from "@maroni/tzel/ui";
import { type SyntheticEvent, useEffect, useState } from "react";

import {
  type TzelNativePaymentAddress,
  type TzelNativeStatus,
  type TzelNativeSubmission,
} from "../../tzelNative";

import { TzelDeposit } from "./TzelDeposit";

const SETUP_GUIDE = "https://github.com/trilitech/tzel/blob/main/docs/shadownet_tutorial.md";

const paymentAddressFields = [
  "d_j",
  "auth_root",
  "auth_pub_seed",
  "nk_tag",
  "ek_v",
  "ek_d",
] as const;

const parsePaymentAddress = (value: string): TzelNativePaymentAddress => {
  let address: unknown;
  try {
    address = JSON.parse(value);
  } catch {
    throw new Error("Paste the full TzEL payment address as JSON.");
  }
  if (typeof address !== "object" || address === null || Array.isArray(address)) {
    throw new Error("Paste the full TzEL payment address as JSON.");
  }
  const fields = Object.fromEntries(
    paymentAddressFields.map(field => {
      const entry: unknown = (address as Record<string, unknown>)[field];
      const expectedLength = field === "ek_v" || field === "ek_d" ? 2368 : 64;
      if (
        typeof entry !== "string" ||
        entry.length !== expectedLength ||
        !/^[0-9a-f]+$/.test(entry)
      ) {
        throw new Error(
          "The TzEL payment address is invalid. Ask the recipient for their full receiving address JSON."
        );
      }
      return [field, entry];
    })
  );
  return fields as TzelNativePaymentAddress;
};

type NativeWallet = NonNullable<Window["tzelWallet"]>;
type Action = "shield" | "send" | "unshield";

const messageFrom = (error: unknown): string =>
  error instanceof Error ? error.message : "The native TzEL wallet request failed.";

const displayMutez = (value: string) => formatMutezAsTez(BigInt(value));

const NativeWalletControls = ({
  wallet,
  status,
}: {
  wallet: NativeWallet;
  status: TzelNativeStatus;
}) => {
  const [action, setAction] = useState<Action>("send");
  const [recipient, setRecipient] = useState("");
  const [amount, setAmount] = useState("");
  const [newAddress, setNewAddress] = useState<TzelNativePaymentAddress | null>(null);
  const [checkedSubmission, setSubmission] = useState<TzelNativeSubmission | null>(null);
  const submission = checkedSubmission ?? status.submission;
  const canSubmit = status.submissionAvailable === true;
  const unresolvedSubmission = submission?.state === "pending" || submission?.state === "unknown";
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [preparedPool, setPreparedPool] = useState<string | null>(null);

  const run = async (operation: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await operation();
    } catch (problem) {
      setError(messageFrom(problem));
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || unresolvedSubmission || !canSubmit) {
      return;
    }
    void run(async () => {
      const mutez = parseTezToMutez(amount);
      if (mutez === null || mutez <= 0n) {
        throw new Error("Enter a positive amount with up to six decimal places.");
      }
      const amountMutez = mutez.toString();
      const destination = recipient.trim();
      setSubmission(null);
      if (action === "shield") {
        setSubmission(await wallet.shield({ poolHash: destination, amountMutez }));
      } else if (action === "send") {
        setSubmission(
          await wallet.send({ recipient: parsePaymentAddress(destination), amountMutez })
        );
      } else {
        setSubmission(await wallet.unshield({ recipient: destination, amountMutez }));
      }
      setAmount("");
      setRecipient("");
    });
  };

  return (
    <div className="maroni-tzel-stack">
      {(status.addresses ?? []).length > 0 && (
        <ul className="maroni-tzel-list">
          {status.addresses?.map(address => (
            <li className="maroni-tzel-row" key={address.index}>
              <span>Address {address.index}</span>
              <strong>{displayMutez(address.available)} available</strong>
            </li>
          ))}
        </ul>
      )}
      <p className="maroni-tzel-banner" data-testid="tzel-no-spend-backup-warning" role="note">
        No spend-key backup is available. Device loss or offboarding makes testnet funds sent to a
        receiving address unrecoverable.
      </p>
      <button
        className="maroni-tzel-button"
        data-umami-control="Create TzEL Receiving Address"
        disabled={busy || unresolvedSubmission}
        onClick={() =>
          void run(async () => {
            setCopied(false);
            setNewAddress((await wallet.receive()).address);
          })
        }
        type="button"
      >
        Create receiving address
      </button>
      {newAddress && (
        <div className="maroni-tzel-stack">
          <label className="maroni-tzel-field">
            Receiving address JSON
            <textarea
              className="maroni-tzel-input"
              readOnly
              rows={3}
              value={JSON.stringify(newAddress)}
            />
          </label>
          <button
            className="maroni-tzel-button"
            onClick={() =>
              void run(async () => {
                await navigator.clipboard.writeText(JSON.stringify(newAddress));
                setCopied(true);
              })
            }
            type="button"
          >
            {copied ? "Copied" : "Copy receiving address"}
          </button>
        </div>
      )}
      {canSubmit ? (
        <>
          <TzelDeposit
            disabled={busy || unresolvedSubmission}
            onPrepared={poolHash => {
              setPreparedPool(poolHash);
              setAction("shield");
              setRecipient(poolHash);
            }}
            wallet={wallet}
          />
          {preparedPool && (
            <p>
              Deposit pool hash: <code>{preparedPool}</code>
            </p>
          )}
        </>
      ) : (
        <p role="status">
          Deposits and private transactions require a verified Shadownet operator and transaction
          path.
        </p>
      )}
      <details>
        <summary>View on another device</summary>
        <div className="maroni-tzel-stack">
          <p>
            Keep a private copy of your viewing export. A native watch wallet can use it to scan for
            incoming notes on another device.
          </p>
          <button
            className="maroni-tzel-button"
            disabled={busy}
            onClick={() => void run(() => wallet.exportViewMaterial())}
            type="button"
          >
            Export viewing keys
          </button>
          <p>Download a status snapshot to open in the Maroni watch view.</p>
          <button
            className="maroni-tzel-button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const json = await wallet.exportViewStatus();
                const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
                const link = document.createElement("a");
                link.href = url;
                link.download = "tzel-watch-status.json";
                try {
                  link.click();
                } finally {
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                }
              })
            }
            type="button"
          >
            Download watch-wallet status
          </button>
        </div>
      </details>
      {canSubmit && (
        <form className="maroni-tzel-stack" onSubmit={submit}>
          <fieldset className="maroni-tzel-stack" disabled={busy || unresolvedSubmission}>
            <legend>Private transaction</legend>
            <label className="maroni-tzel-field">
              Transaction type
              <select
                className="maroni-tzel-input"
                onChange={event => {
                  const next = event.target.value;
                  if (next === "shield" || next === "send" || next === "unshield") {
                    setAction(next);
                    setRecipient("");
                    setError(null);
                  }
                }}
                value={action}
              >
                <option value="send">Private send</option>
                <option value="shield">Shield an existing deposit</option>
                <option value="unshield">Unshield to Tezos</option>
              </select>
            </label>
            {action === "send" ? (
              <label className="maroni-tzel-field">
                Recipient payment address JSON
                <textarea
                  className="maroni-tzel-input"
                  maxLength={8192}
                  onChange={event => setRecipient(event.target.value)}
                  required
                  rows={3}
                  value={recipient}
                />
              </label>
            ) : (
              <label className="maroni-tzel-field">
                {action === "shield" ? "Funded deposit pool hash" : "Tezos recipient address"}
                <input
                  className="maroni-tzel-input"
                  maxLength={128}
                  onChange={event => setRecipient(event.target.value)}
                  required
                  value={recipient}
                />
              </label>
            )}
            {action === "shield" && (
              <p>
                Use the pool hash from your deposit in the upstream wallet. Wait for the native
                wallet to report that the pool is funded.
              </p>
            )}
            <label className="maroni-tzel-field">
              Amount in XTZ
              <input
                className="maroni-tzel-input"
                inputMode="decimal"
                maxLength={21}
                onChange={event => setAmount(event.target.value)}
                required
                value={amount}
              />
            </label>
            <button className="maroni-tzel-button maroni-tzel-button--primary" type="submit">
              Review transaction
            </button>
          </fieldset>
        </form>
      )}
      {busy && <p role="status">Waiting for the native wallet…</p>}
      {error && (
        <p className="maroni-tzel-error" role="alert">
          {error}
        </p>
      )}
      {submission && (
        <div className="maroni-tzel-stack">
          <p role="status">Submission status: {submission.state}</p>
          {submission.submissionId && <code>{submission.submissionId}</code>}
          {submission.operationHash && <code>{submission.operationHash}</code>}
          {submission.submissionId && (
            <button
              className="maroni-tzel-button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  setSubmission(
                    await wallet.submissionStatus({ submissionId: submission.submissionId! })
                  );
                })
              }
              type="button"
            >
              Check submission
            </button>
          )}
        </div>
      )}
    </div>
  );
};

const TzelWallet = () => {
  const wallet = window.tzelWallet;
  const [status, setStatus] = useState<TzelNativeStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    if (!wallet) {
      return undefined;
    }
    let mounted = true;
    void wallet.status().then(
      result => {
        if (mounted) {
          setStatus(result);
        }
      },
      problem => {
        if (mounted) {
          setError(messageFrom(problem));
        }
      }
    );
    return () => {
      mounted = false;
    };
  }, [wallet]);

  const update = async (method: () => Promise<TzelNativeStatus>) => {
    setUpdating(true);
    setError(null);
    try {
      setStatus(await method());
    } catch (problem) {
      setError(messageFrom(problem));
    } finally {
      setUpdating(false);
    }
  };

  if (status?.state === "view-only") {
    return <TzelWatchView />;
  }

  return (
    <section
      aria-label="TzEL native wallet"
      className="maroni-tzel-card"
      data-testid="tzel-vault-card"
    >
      <h3 className="maroni-tzel-title">TzEL native wallet</h3>
      <p className="maroni-tzel-banner">Shadownet only. Use test XTZ.</p>
      {(!wallet || status?.state === "unavailable") && (
        <div className="maroni-tzel-stack">
          <p>
            The native TzEL wallet is unavailable. Install it separately and configure its Shadownet
            profile before opening it in Maroni.
          </p>
          <a href={SETUP_GUIDE} rel="noreferrer" target="_blank">
            Open the upstream setup guide
          </a>
        </div>
      )}
      {status?.message && <p>{status.message}</p>}
      {wallet && !status && !error && <p role="status">Checking the native wallet…</p>}
      {updating && <p role="status">Waiting for the native wallet…</p>}
      {error && (
        <p className="maroni-tzel-error" role="alert">
          {error}
        </p>
      )}
      {wallet && (status?.state === "unavailable" || (!status && error)) && (
        <button
          className="maroni-tzel-button"
          disabled={updating}
          onClick={() => void update(() => wallet.status())}
          type="button"
        >
          Retry
        </button>
      )}
      {(!wallet || status?.state === "unavailable") && (
        <details>
          <summary>Open a watch-wallet snapshot</summary>
          <TzelWatchView />
        </details>
      )}
      {wallet && status?.state === "uninitialized" && (
        <button
          className="maroni-tzel-button maroni-tzel-button--primary"
          disabled={updating}
          onClick={() => void update(() => wallet.initialize())}
          type="button"
        >
          Create a native wallet
        </button>
      )}
      {wallet && status?.state === "ready" && (
        <>
          <button
            className="maroni-tzel-button"
            disabled={updating}
            onClick={() => void update(() => wallet.sync())}
            type="button"
          >
            Sync native wallet
          </button>
          <NativeWalletControls wallet={wallet} status={status} />
        </>
      )}
    </section>
  );
};

export default TzelWallet;
