import {
  Button,
  Center,
  Flex,
  FormControl,
  Heading,
  Icon,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Text,
} from "@maroni/components/ui";
import {
  FormFieldError,
  FormSubmitButton,
  MnemonicWordField,
  useAppForm,
  useDynamicModalContext,
  useFieldError,
} from "@maroni/components";
import { selectRandomElements } from "@maroni/core";
import { accountsActions, useAppDispatch, useCurrentAccount } from "@maroni/state";
import { useState } from "react";

import { KeyIcon } from "../../../assets/icons";
import { IS_DEV } from "../../../env";
import { useColor } from "../../../styles/useColor";
import { ModalBackButton } from "../../BackButton";
import { ModalCloseButton } from "../../CloseButton";
import { MnemonicWord } from "../../MnemonicWord";

type VerifySeedphraseModalProps = {
  seedPhrase: string;
};

const VerifyWordSlot = ({ index }: { index: number }) => {
  const { isVisible } = useFieldError();

  return (
    <FormControl isInvalid={isVisible}>
      <MnemonicWord
        index={index}
        indexProps={{
          fontSize: { base: "12px", md: "18px" },
        }}
      >
        <MnemonicWordField
          inputProps={{
            variant: "mnemonic",
            placeholder: `word #${index + 1}`,
            fontSize: { base: "12px", md: "18px" },
            paddingLeft: { base: "31px", md: "46px" },
            height: "48px",
          }}
          listProps={{
            marginTop: "6px",
          }}
        />
      </MnemonicWord>
      <FormFieldError fontSize={{ base: "12px", md: "16px" }} />
    </FormControl>
  );
};

export const VerifySeedphraseModal = ({ seedPhrase }: VerifySeedphraseModalProps) => {
  const color = useColor();
  const dispatch = useAppDispatch();
  const currentAccount = useCurrentAccount()!;
  const { onClose } = useDynamicModalContext();

  const seedphraseArray = seedPhrase.split(" ");
  const [randomElements] = useState(() => selectRandomElements(seedphraseArray, 3));

  const onSubmit = () => {
    dispatch(
      accountsActions.setIsVerified({
        pkh: currentAccount.address.pkh,
        isVerified: true,
      })
    );

    dispatch(accountsActions.setPassword(""));

    onClose();
  };

  const form = useAppForm({
    defaultValues: Object.fromEntries(
      randomElements.map(({ index }) => [`word${index + 1}`, ""])
    ) as Record<string, string>,
    onSubmit: () => {
      onSubmit();
    },
  });

  return (
    <ModalContent>
      <ModalHeader>
        <ModalBackButton />
        <ModalCloseButton />
        <Center flexDirection="column" gap="12px">
          <Icon as={KeyIcon} boxSize="24px" marginBottom="4px" color={color("400")} />
          <Heading size="xl">Verify Seed Phrase</Heading>
          <Text width="full" color={color("700")} fontWeight="400" textAlign="center" size="md">
            To verify, please type in the word that corresponds to each sequence number.
          </Text>
        </Center>
      </ModalHeader>
      <form.AppForm>
        <form
          onSubmit={event => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <ModalBody>
            <Flex
              flexDirection={{ base: "column", md: "row" }}
              gap={{ base: "6px", md: "12px" }}
              userSelect="none"
              data-testid="mnemonic-words"
            >
              {randomElements.map(({ index, value }) => {
                const inputName = `word${index + 1}`;
                const validateWord = ({ value: entered }: { value: string }) => {
                  if (!entered) {
                    return "Required";
                  }
                  if (entered !== value) {
                    return "Word doesn't match";
                  }
                  return undefined;
                };

                return (
                  <form.AppField
                    key={index}
                    name={inputName}
                    validators={{
                      onMount: validateWord,
                      onChange: validateWord,
                    }}
                  >
                    {() => <VerifyWordSlot index={index} />}
                  </form.AppField>
                );
              })}
            </Flex>
          </ModalBody>
          <ModalFooter flexDirection="column">
            <FormSubmitButton width="full" variant="primary">
              Verify
            </FormSubmitButton>

            {IS_DEV && (
              <Button width="100%" marginTop="12px" onClick={onSubmit} variant="secondary">
                Bypass (dev only)
              </Button>
            )}
          </ModalFooter>
        </form>
      </form.AppForm>
    </ModalContent>
  );
};
