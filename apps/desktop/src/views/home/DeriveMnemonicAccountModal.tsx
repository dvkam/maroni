import { confirmAccountSave } from "../../vault/saveAccount";
import { ModalCloseButton, ModalContent, useToast } from "@maroni/components/ui";
import { DEFAULT_ACCOUNT_LABEL } from "@maroni/core";
import { type CheckPassword, useAsyncActionHandler, useDeriveMnemonicAccount } from "@maroni/state";
import { useState } from "react";

import { EnterPassword } from "../../components/Onboarding/masterPassword/password/EnterPassword";
import { NameAccountDisplay } from "../../components/Onboarding/nameAccount/NameAccountDisplay";

export const DeriveMnemonicAccountModal = ({
  onDone,
  fingerPrint,
}: {
  onDone: () => void;
  fingerPrint: string;
}) => {
  const [name, setName] = useState<string | undefined>();
  const { isLoading, handleAsyncAction } = useAsyncActionHandler();
  const toast = useToast();
  const deriveMnemonicAccount = useDeriveMnemonicAccount();

  const handleSubmit = (
    { name, password }: { name: string; password: string },
    checkPassword: CheckPassword
  ) =>
    handleAsyncAction(
      async () => {
        await checkPassword(async () =>
          deriveMnemonicAccount({
            fingerPrint,
            password,
            label: name.trim() || DEFAULT_ACCOUNT_LABEL,
          })
        );
        await confirmAccountSave();
        onDone();

        toast({
          description: `New account created! Successfully derived account from ${fingerPrint}`,
        });
      },
      { title: "Failed to derive new account" }
    );

  return (
    <ModalContent>
      <ModalCloseButton />
      {name ? (
        <EnterPassword
          isLoading={isLoading}
          onSubmit={(password, checkPassword) => handleSubmit({ name, password }, checkPassword)}
        />
      ) : (
        <NameAccountDisplay
          onSubmit={p => setName(p.accountName)}
          subtitle={`Name the new account derived from ${fingerPrint}`}
        />
      )}
    </ModalContent>
  );
};
