import { useQueryClient } from "@tanstack/react-query";
import { type Account, type ImplicitAccount } from "@maroni/core";

import { useRemoveBeaconPeersByAccounts } from "./beacon";
import { useDisconnectWalletConnectSessionsByAccounts } from "./WalletConnect";
import { useCurrentAccount, useImplicitAccounts } from "./getAccountData";
import { useMultisigAccounts } from "./multisig";
import { useSelectedNetwork } from "./network";
import { useAppDispatch } from "./useAppDispatch";
import { removeAccountsFromCache, removePendingOperationsFromCache } from "../queries";
import { accountsActions, batchesActions, beaconActions, multisigsActions } from "../slices";

/**
 * Hook for cleaning up data related to deleted accounts.
 *
 * Removes
 *   - deleted accounts dependencies
 *   - obsolete multisigs' dependencies
 *
 * Multisigs themselves are not being removed here, but will be cleaned up on the next data refetch.
 */
export const useRemoveDependenciesAndMultisigs = () => {
  const dispatch = useAppDispatch();
  const queryClient = useQueryClient();
  const network = useSelectedNetwork();
  const getMultisigsToRemove = useGetMultisigsToRemove();
  const removeAccountsDependencies = useRemoveAccountsDependencies();

  return (accountsToRemove: ImplicitAccount[]) => {
    const multisigsToRemove = getMultisigsToRemove(accountsToRemove);

    removeAccountsDependencies([...accountsToRemove, ...multisigsToRemove]);

    const operationIdsToRemove = multisigsToRemove.map(m => String(m.pendingOperationsBigmapId));
    removePendingOperationsFromCache(queryClient, network, operationIdsToRemove);
    dispatch(multisigsActions.removeMultisigsData(multisigsToRemove.map(m => m.address.pkh)));
  };
};

/**
 * Hook for removing stored accounts' data.
 *
 * That means:
 * - removing all batches related to the given accounts
 * - removing all peers related to the given accounts
 * - ending the WalletConnect sessions of the given accounts
 * - balances of the given accounts
 */
const useRemoveAccountsDependencies = () => {
  const dispatch = useAppDispatch();
  const queryClient = useQueryClient();
  const network = useSelectedNetwork();
  const removePeersByAccounts = useRemoveBeaconPeersByAccounts();
  const disconnectWalletConnectSessions = useDisconnectWalletConnectSessionsByAccounts();
  const currentAccount = useCurrentAccount();
  const implicitAccounts = useImplicitAccounts();

  return (accounts: Account[]) => {
    const pkhs = accounts.map(account => account.address.pkh);
    dispatch(batchesActions.removeByAccounts(pkhs));
    void removePeersByAccounts(pkhs);
    dispatch(beaconActions.removeConnections(pkhs));
    void disconnectWalletConnectSessions(pkhs);
    removeAccountsFromCache(queryClient, network, pkhs);

    if (!accounts.find(acc => acc.address.pkh === currentAccount?.address.pkh)) {
      return;
    }

    const remainingAccount = implicitAccounts.find(account => !pkhs.includes(account.address.pkh));

    dispatch(accountsActions.setCurrent(remainingAccount?.address.pkh));
  };
};

/**
 * Hook for getting obsolete multisigs.
 *
 * I. e. multisigs for which all signer accounts were removed.
 *
 * Hook checks currently stored implicit accounts, but ignores deletedAccounts.
 */
const useGetMultisigsToRemove = () => {
  const implicit = useImplicitAccounts();
  const multisig = useMultisigAccounts();

  return (accountsToRemove: ImplicitAccount[]) => {
    const deletedPkhs = new Set(accountsToRemove.map(account => account.address.pkh));
    const remainingPkhs = new Set(
      implicit.map(account => account.address.pkh).filter(address => !deletedPkhs.has(address))
    );
    return multisig.filter(item => !item.signers.some(signer => remainingPkhs.has(signer.pkh)));
  };
};
