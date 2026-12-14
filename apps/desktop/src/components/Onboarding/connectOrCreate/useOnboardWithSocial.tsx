import { confirmAccountSave } from "../../../vault/saveAccount";
import { useToast } from "@maroni/components/ui";
import { withTimeout } from "@maroni/core";
import * as Auth from "@maroni/social-auth";
import { useAsyncActionHandler, useRestoreSocial } from "@maroni/state";
import { getPublicKeyPairFromSk } from "@maroni/tezos";
import { minutesToMilliseconds } from "date-fns";
import { useCallback } from "react";

import { needsWalletPassword } from "../../../vault/onboarding";

const LOGIN_TIMEOUT = minutesToMilliseconds(1);

export type SocialButtonProps = {
  /** Called once the account is added. */
  readonly onAuth: () => void;
  /**
   * Called instead of the sign-in while the wallet has no password yet: every wallet opens with
   * one, so it is chosen first (the onboarding's "Choose a Password" step).
   */
  readonly onPasswordNeeded?: ((idp: Auth.IDP) => void) | undefined;
};

/**
 * Hook to onboard with a social identity provider.
 * Handles the authentication process and adds the account to the user's wallet.
 *
 * @param idp - the identity provider to use for authentication
 * @param onAuth - callback which will be called on a successful authentication
 * @param onPasswordNeeded - called instead, before any sign-in, while the wallet has no password
 */
export const useOnboardWithSocial = (
  idp: Auth.IDP,
  onAuth: () => void,
  onPasswordNeeded?: SocialButtonProps["onPasswordNeeded"]
) => {
  const toast = useToast();
  const { isLoading, handleAsyncAction } = useAsyncActionHandler();
  const restoreSocial = useRestoreSocial();

  const onboard = useCallback(async () => {
    if (onPasswordNeeded !== undefined && needsWalletPassword()) {
      onPasswordNeeded(idp);
      return;
    }
    await handleAsyncAction(
      async () => {
        const { secretKey, name, id, email } = await withTimeout(
          () => Auth.forIDP(idp).getCredentials(),
          LOGIN_TIMEOUT
        );
        const { pk, pkh } = await getPublicKeyPairFromSk(secretKey);
        restoreSocial(pk, pkh, email || name || id, idp);
        await confirmAccountSave();
        toast({ description: `Successfully added ${name || id} account`, status: "success" });
        onAuth();
      },
      { title: "Social login failed" }
    );
  }, [idp, toast, handleAsyncAction, restoreSocial, onAuth, onPasswordNeeded]);

  return { isLoading, onboard };
};
