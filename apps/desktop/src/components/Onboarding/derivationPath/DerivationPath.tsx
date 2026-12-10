import { FormSubmitButton, useAppForm } from "@maroni/components";
import { Center, FormControl, Switch, Text, Tooltip } from "@maroni/components/ui";
import {
  AVAILABLE_DERIVATION_PATH_TEMPLATES,
  DEFAULT_DERIVATION_PATH_TEMPLATE,
  defaultDerivationPathTemplate,
  deriveSecretKey,
  getDefaultDerivationPath,
} from "@maroni/tezos";
import { useState } from "react";

import { SlashIcon } from "../../../assets/icons";
import colors from "../../../style/colors";
import { ExternalLink } from "../../ExternalLink";
import { FieldErrorMessage, FormFieldControl, FormTextInput } from "../../FormFields";
import { Select } from "../../Select";
import { ModalContentWrapper } from "../ModalContentWrapper";
import { type DerivationPathStep, type OnboardingStep } from "../OnboardingStep";

/**
 * Component represents the derivation path step in the onboarding flow
 * It's used for ledger & mnemonic accounts
 *
 * @param goToStep - function to go to the next step.
 * @param account - ledger/mnemonic account data collected in previous steps.
 */
export const DerivationPath = ({
  goToStep,
  account,
}: {
  goToStep: (step: OnboardingStep) => void;
  account: DerivationPathStep["account"];
}) => {
  const [isCustomPath, setIsCustomPath] = useState(false);

  const onSubmit = async ({
    derivationPathTemplate,
    derivationPath,
  }: {
    derivationPathTemplate: string;
    derivationPath: string;
  }) => {
    switch (account.type) {
      case "ledger": {
        if (isCustomPath) {
          return goToStep({
            type: "restoreLedger",
            account: {
              ...account,
              derivationPath: normalizeDerivationPath(derivationPath),
            },
          });
        }

        return goToStep({
          type: "restoreLedger",
          account: {
            ...account,
            derivationPathTemplate: normalizeDerivationPath(derivationPathTemplate),
          },
        });
      }
      case "mnemonic": {
        if (isCustomPath) {
          /**
           * we cannot guess the derivation path pattern from a custom path
           * so we simply convert a mnemonic account to a secret key one
           * when a custom path is used
           */
          const secretKey = await deriveSecretKey(account.mnemonic, derivationPath, "ed25519");
          return goToStep({
            type: "masterPassword",
            account: { type: "secret_key", secretKey, label: account.label },
          });
        }
        return goToStep({
          type: "masterPassword",
          account: { ...account, derivationPathTemplate },
        });
      }
    }
  };

  const form = useAppForm({
    defaultValues: {
      derivationPathTemplate: defaultDerivationPathTemplate,
      derivationPath: getDefaultDerivationPath(0),
    },
    onSubmit: async ({ value }) => {
      await onSubmit(value);
    },
  });

  const validateCustomPath = ({ value }: { value: string }): string | undefined => {
    const result = validateDerivationPath(value);
    return result === true ? undefined : result;
  };

  const handleToggleCustomPath = () => {
    const next = !isCustomPath;
    setIsCustomPath(next);
    if (!next) {
      form.setFieldValue("derivationPath", getDefaultDerivationPath(0));
    }
  };

  return (
    <ModalContentWrapper
      icon=<SlashIcon />
      subtitle="Choose a custom derivation path or select the default derivation path and use the default key."
      title="Derivation Path"
    >
      <form.AppForm>
        <form
          onSubmit={event => {
            event.preventDefault();
            void form.handleSubmit();
          }}
          style={{ width: "100%" }}
        >
          <Center width="100%" marginBottom="12px">
            <Text fontWeight={isCustomPath ? 400 : 600} size="sm">
              Default Path
            </Text>
            <Switch
              data-testid="custom-path-switch"
              marginX="10px"
              onChange={handleToggleCustomPath}
              variant="danger"
            />
            <Text fontWeight={isCustomPath ? 600 : 400} size="sm">
              Custom Path
            </Text>
          </Center>
          {isCustomPath && (
            <>
              <Center marginTop="16px" marginBottom="32px">
                <Text width="340px" color={colors.orange} textAlign="center" size="xs">
                  Please write down to your derivation path. You may not be able to restore your
                  data if you lose it.
                </Text>
              </Center>
              <form.AppField
                name="derivationPath"
                validators={{
                  onMount: validateCustomPath,
                  onChange: validateCustomPath,
                }}
              >
                {() => (
                  <FormFieldControl marginBottom="20px">
                    <FormTextInput
                      fontSize="sm"
                      textAlign="center"
                      data-testid="custom-path-input"
                    />
                    <FieldErrorMessage data-testid="error-message" />
                  </FormFieldControl>
                )}
              </form.AppField>
            </>
          )}
          {!isCustomPath && (
            <FormControl marginTop="32px" marginBottom="20px">
              <Select
                onChange={newVal => form.setFieldValue("derivationPathTemplate", newVal)}
                options={AVAILABLE_DERIVATION_PATH_TEMPLATES}
                selected={DEFAULT_DERIVATION_PATH_TEMPLATE}
              />
            </FormControl>
          )}
          <FormSubmitButton width="100%" marginTop="12px" size="lg">
            Continue
          </FormSubmitButton>

          <ExternalLink
            display="block"
            width="100%"
            marginTop="32px"
            textAlign="center"
            href="https://github.com/bitcoin/bips/blob/master/bip-0044.mediawiki"
          >
            <Tooltip
              backgroundColor="white"
              defaultIsOpen={false}
              hasArrow
              label="Derivation path is a set of directions that helps create different secret keys; it starts from a master key or seed."
            >
              <Text
                color={colors.blue}
                fontWeight={600}
                textDecoration="underline"
                _hover={{ textDecoration: "underline" }}
                size="sm"
              >
                What's a Derivation Path?
              </Text>
            </Tooltip>
          </ExternalLink>
        </form>
      </form.AppForm>
    </ModalContentWrapper>
  );
};

export const normalizeDerivationPath = (path: string) =>
  path.trim().toLowerCase().replace("m/", "");

/**
 * A valid derivation path should:
 *  - start with 44'/1729'/
 *  - contain only numbers, single quotes and slashes
 *  - end with a number followed by a single quote
 * Examples:
 *  44'/1729'/0'/0'
 *  44'/1729'/0'/0'/0'
 *  44'/1729'/0'/123'
 *  44'/1729'/0'
 *
 * Note: it doesn't take the `m/` prefix into account
 *
 * @param path - derivation path (not pattern)
 * @returns error message or true if the path is valid
 */
export const validateDerivationPath = (path: string): string | true => {
  const normalized = normalizeDerivationPath(path);
  if (normalized.length === 0) {
    return "Derivation path is required";
  }
  if (!normalized.startsWith("44'/1729'/")) {
    return "Derivation path must start with `44'/1729'/`";
  }
  if (!normalized.match(new RegExp("^44'/1729'/([0-9]+'/)*([0-9]+')$"))) {
    return "Invalid derivation path";
  }
  return true;
};
