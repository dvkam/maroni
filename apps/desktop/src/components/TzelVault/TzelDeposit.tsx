import { useDynamicModalContext } from "@maroni/components";
import { ModalBody, ModalContent, ModalFooter } from "@maroni/components/ui";
import { type EstimatedAccountOperations, estimate, makeAccountOperations } from "@maroni/core";
import {
  type UmamiStore,
  isCanonicalShadownet,
  isTzelEnabled,
  useImplicitAccounts,
  useIsTzelActive,
} from "@maroni/state";
import { SHADOWNET, parseContractPkh } from "@maroni/tezos";
import { formatMutezAsTez, parseTezToMutez } from "@maroni/tzel";
import { type SyntheticEvent, useState } from "react";
import { FormProvider } from "react-hook-form";
import { useStore } from "react-redux";

import { FormPageHeader } from "../SendFlow/FormPageHeader";
import { SignButton } from "../SendFlow/SignButton";
import { SignPageFee } from "../SendFlow/SignPageFee";
import { useSignPageHelpers } from "../SendFlow/utils";

type NativeWallet = NonNullable<Window["tzelWallet"]>;
type PreparedDeposit = Awaited<ReturnType<NativeWallet["prepareDeposit"]>>;
type TzelStoreState = ReturnType<UmamiStore["getState"]>;

const checkShadownetLabs = ({ labs, networks }: TzelStoreState) => {
  if (!isTzelEnabled(labs.tzelEnabled) || !isCanonicalShadownet(networks.current)) {
    throw new Error("Switch back to Shadownet with TzEL enabled to continue.");
  }
};

const TzelDepositApproval = ({
  deposit,
  estimatedOperations,
  wallet,
}: {
  deposit: PreparedDeposit;
  estimatedOperations: EstimatedAccountOperations;
  wallet: NativeWallet;
}) => {
  const store = useStore<TzelStoreState>();
  const isTzelActive = useIsTzelActive();
  const { fee, form, isLoading, onSign, signer } = useSignPageHelpers(
    estimatedOperations,
    "single"
  );

  return (
    <FormProvider {...form}>
      <ModalContent>
        <FormPageHeader title="Review Shadownet deposit" />
        <ModalBody>
          <dl className="maroni-tzel-details">
            <dt>Funding account</dt>
            <dd>{signer.address.pkh}</dd>
            <dt>TzEL bridge</dt>
            <dd>{deposit.bridgeContract}</dd>
            <dt>Entry point</dt>
            <dd>{deposit.entrypoint}</dd>
            <dt>Deposit amount</dt>
            <dd>{formatMutezAsTez(BigInt(deposit.amountMutez))}</dd>
            <dt>Deposit pool hash</dt>
            <dd>{deposit.poolHash}</dd>
          </dl>
          <SignPageFee fee={fee} />
          <p>After the deposit is credited to this pool, use its hash to shield funds.</p>
        </ModalBody>
        <ModalFooter>
          <SignButton
            isDisabled={!isTzelActive}
            isLoading={isLoading}
            network={SHADOWNET}
            onSubmit={async toolkit => {
              checkShadownetLabs(store.getState());
              const status = await wallet.status();
              if (status.state !== "ready" || status.submissionAvailable !== true) {
                throw new Error("The Shadownet wallet cannot submit transactions right now.");
              }
              checkShadownetLabs(store.getState());
              return onSign(toolkit);
            }}
            signer={signer}
            text="Approve deposit"
          />
        </ModalFooter>
      </ModalContent>
    </FormProvider>
  );
};

export const TzelDeposit = ({
  wallet,
  disabled,
  onPrepared,
}: {
  wallet: NativeWallet;
  disabled: boolean;
  onPrepared: (poolHash: string) => void;
}) => {
  const accounts = useImplicitAccounts();
  const store = useStore<TzelStoreState>();
  const { openWith } = useDynamicModalContext();
  const [amount, setAmount] = useState("");
  const [sourceAddress, setSourceAddress] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const prepare = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || disabled) {
      return;
    }
    setError(null);
    setBusy(true);
    try {
      checkShadownetLabs(store.getState());
      const source = accounts.find(account => account.address.pkh === sourceAddress);
      const mutez = parseTezToMutez(amount);
      if (!source || mutez === null || mutez <= 0n || mutez > BigInt(Number.MAX_SAFE_INTEGER)) {
        throw new Error("Choose a funding account and enter a valid Shadownet deposit amount.");
      }
      const deposit = await wallet.prepareDeposit({ amountMutez: mutez.toString() });
      if (deposit.amountMutez !== mutez.toString()) {
        throw new Error("The prepared deposit does not match your request.");
      }
      checkShadownetLabs(store.getState());
      const operations = makeAccountOperations(source, source, [
        {
          type: "contract_call",
          contract: parseContractPkh(deposit.bridgeContract),
          amount: deposit.amountMutez,
          entrypoint: deposit.entrypoint,
          args: deposit.params,
        },
      ]);
      const estimated = await estimate(operations, SHADOWNET);
      checkShadownetLabs(store.getState());
      onPrepared(deposit.poolHash);
      await openWith(
        <TzelDepositApproval deposit={deposit} estimatedOperations={estimated} wallet={wallet} />
      );
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not prepare the deposit.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <details>
      <summary>Fund a deposit pool</summary>
      <form className="maroni-tzel-stack" onSubmit={event => void prepare(event)}>
        <p>Deposit test XTZ from a Maroni account to the Shadownet TzEL bridge.</p>
        {accounts.length === 0 ? (
          <p>Add a Maroni account to fund a deposit pool.</p>
        ) : (
          <fieldset className="maroni-tzel-stack" disabled={disabled || busy}>
            <legend>Deposit details</legend>
            <label className="maroni-tzel-field">
              Funding account
              <select
                className="maroni-tzel-input"
                onChange={event => setSourceAddress(event.target.value)}
                required
                value={sourceAddress}
              >
                <option value="">Select an account</option>
                {accounts.map(account => (
                  <option key={account.address.pkh} value={account.address.pkh}>
                    {account.label} ({account.address.pkh})
                  </option>
                ))}
              </select>
            </label>
            <label className="maroni-tzel-field">
              Deposit amount in XTZ
              <input
                className="maroni-tzel-input"
                inputMode="decimal"
                maxLength={21}
                onChange={event => setAmount(event.target.value)}
                required
                value={amount}
              />
            </label>
            <button className="maroni-tzel-button" type="submit">
              Review deposit
            </button>
          </fieldset>
        )}
        {busy && <p role="status">Preparing deposit…</p>}
        {error && (
          <p className="maroni-tzel-error" role="alert">
            {error}
          </p>
        )}
      </form>
    </details>
  );
};
