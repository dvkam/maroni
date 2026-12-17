import { useDynamicModalContext } from "@maroni/components";
import { getSignInIdentity, withTimeout } from "@maroni/core";
import { type IDP } from "@maroni/social-auth";
import { useAsyncActionHandler, useRestoreSocial } from "@maroni/state";
import { getPublicKeyPairFromSk } from "@maroni/tezos";
import { useCustomToast } from "@maroni/utils";
import { minutesToMilliseconds } from "date-fns";
import { useCallback } from "react";

import {
  trackSocialLoginButtonClick,
  trackSuccessfulSocialConnection,
} from "../../../utils/analytics";
import { confirmAccountSave, setupPersistence } from "../../../utils/store";

const LOGIN_TIMEOUT = minutesToMilliseconds(1);

/**
 * Hook to onboard with a social identity provider.
 * Handles the authentication process and adds the account to the user's wallet.
 *
 * @param idp - the identity provider to use for authentication
 * @param onAuth - callback which will be called on a successful authentication
 */
export const useOnboardWithSocial = (idp: IDP, onAuth?: () => void) => {
  const toast = useCustomToast();
  const { onClose } = useDynamicModalContext();
  const { isLoading, handleAsyncAction } = useAsyncActionHandler();
  const restoreSocial = useRestoreSocial();

  const onboard = useCallback(
    () =>
      handleAsyncAction(
        async () => {
          trackSocialLoginButtonClick("onboarding", idp);
          const { forIDP } = await import("@maroni/social-auth");
          const { secretKey, name, id, email } = await withTimeout(
            () => forIDP(idp).getCredentials(),
            LOGIN_TIMEOUT
          );
          const { pk, pkh } = await getPublicKeyPairFromSk(secretKey);
          restoreSocial(pk, pkh, email || name || id, idp, getSignInIdentity({ email, name }));

          // Initialize persistence with the secret key
          await setupPersistence(secretKey);
          await confirmAccountSave();

          trackSuccessfulSocialConnection("onboarding", idp);
          toast({ description: `Successfully added ${name || id} account`, status: "success" });
          onAuth?.();
          onClose();
        },
        { title: "Social login failed" }
      ),
    [idp, toast, handleAsyncAction, restoreSocial, onAuth, onClose]
  );

  return { isLoading, onboard };
};

/**
 * Hook to login with a social identity provider.
 * Handles the authentication process and decrypts the localstorage.
 *
 * @param idp - the identity provider to use for authentication
 */
export const useLoginWithSocial = (idp: IDP) => {
  const { isLoading, handleAsyncAction } = useAsyncActionHandler();

  const login = useCallback(
    () =>
      handleAsyncAction(
        async () => {
          trackSocialLoginButtonClick("onboarding", idp);
          const { forIDP } = await import("@maroni/social-auth");
          const { secretKey } = await withTimeout(
            () => forIDP(idp).getCredentials(),
            LOGIN_TIMEOUT
          );
          await setupPersistence(secretKey);
          await confirmAccountSave();
        },
        { title: "Social login failed" }
      ),
    [idp, handleAsyncAction]
  );

  return { isLoading, login };
};
