import { confirmAccountSave } from "../../../utils/store";
import { Button, Flex, Heading, Link, ListItem, OrderedList, Text } from "@maroni/components/ui";
import { type Curves } from "@taquito/signer";
import { useAppForm, useDynamicModalContext, useMultiFormStore } from "@maroni/components";
import {
  useAsyncActionHandler,
  useGetNextAvailableAccountLabels,
  useRestoreLedger,
} from "@maroni/state";
import {
  defaultDerivationPathTemplate,
  getLedgerPublicKeyPair,
  makeDerivationPath,
  parseImplicitPkh,
} from "@maroni/tezos";

import { useColor } from "../../../styles/useColor";
import { trackOnboardingEvent } from "../../../utils/analytics";
import { AdvancedAccountSettings } from "../AdvancedAccountSettings";

type FormFields = {
  derivationPath: string;
  curve: Curves;
};

export const LedgerTab = () => {
  const color = useColor();
  const restoreLedger = useRestoreLedger();
  const { onClose } = useDynamicModalContext();
  const getNextAvailableAccountLabels = useGetNextAvailableAccountLabels();
  const draft = useMultiFormStore();
  const { handleAsyncAction, isLoading } = useAsyncActionHandler();

  const onSubmit = ({ derivationPath: derivationPathTemplate, curve }: FormFields) =>
    handleAsyncAction(async () => {
      trackOnboardingEvent("proceed_with_ledger");

      const derivationPath = makeDerivationPath(derivationPathTemplate, 0);
      const { pk, pkh } = await getLedgerPublicKeyPair(derivationPath, curve);

      restoreLedger({
        type: "ledger",
        derivationPathTemplate,
        derivationPath,
        pk,
        address: parseImplicitPkh(pkh),
        label: getNextAvailableAccountLabels("Account")[0] ?? "Account",
        curve,
      });
      await confirmAccountSave();
      return onClose();
    });

  const form = useAppForm({
    defaultValues: draft.mergeDefaults<FormFields>({
      derivationPath: defaultDerivationPathTemplate,
      curve: "ed25519",
    }),
    onSubmit: async ({ value }) => {
      draft.commit(value);
      await onSubmit(value);
    },
  });

  return (
    <form.AppForm>
      <form
        onSubmit={event => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <Flex flexDirection="column" gap="30px">
          <OrderedList marginLeft="0" listStyleType="none" spacing="12px" variant="explanation">
            <ListItem>
              <Heading color={color("black")} size="lg">
                1
              </Heading>
              Plug in your ledger into your computer
            </ListItem>

            <ListItem>
              <Heading color={color("black")} size="lg">
                2
              </Heading>
              Unlock your ledger
            </ListItem>

            <ListItem>
              <Heading color={color("black")} size="lg">
                3
              </Heading>

              <Text>
                Ensure your ledger has the{" "}
                <Link
                  textDecoration="underline"
                  _hover={{ color: color("600") }}
                  href="https://support.ledger.com/article/360002731113-zd"
                  isExternal
                >
                  latest firmware
                </Link>{" "}
                version
              </Text>
            </ListItem>

            <ListItem>
              <Heading color={color("black")} size="lg">
                4
              </Heading>

              <Text>
                Install & open the{" "}
                <Link
                  textDecoration="underline"
                  _hover={{ color: color("600") }}
                  href="https://support.ledger.com/article/360016057774-zd"
                  isExternal
                >
                  Tezos Wallet
                </Link>{" "}
                app on your ledger
              </Text>
            </ListItem>

            <ListItem>
              <Heading color={color("black")} size="lg">
                5
              </Heading>
              Click the button below & confirm on your ledger
            </ListItem>
          </OrderedList>

          <AdvancedAccountSettings />

          <Button width="full" isLoading={isLoading} type="submit" variant="primary">
            Import wallet
          </Button>
        </Flex>
      </form>
    </form.AppForm>
  );
};
