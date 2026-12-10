import { FormSubmitButton, MnemonicWordField, useAppForm } from "@maroni/components";
import {
  Box,
  Button,
  ChevronDownIcon,
  Grid,
  GridItem,
  Heading,
  Select,
  VStack,
} from "@maroni/components/ui";
import { useAsyncActionHandler } from "@maroni/state";
import { mnemonic1 } from "@maroni/test-utils";
import { CustomError } from "@maroni/utils";
import { validateMnemonic } from "bip39";
import { useState } from "react";

import { KeyIcon } from "../../../assets/icons";
import { IS_DEV } from "../../../env";
import colors from "../../../style/colors";
import { ModalContentWrapper } from "../ModalContentWrapper";
import { type OnboardingStep } from "../OnboardingStep";

const mnemonicSizes = [12, 15, 18, 24];

const validateMnemonicWords = ({ value }: { value: { mnemonic: string[] } }): string | undefined =>
  value.mnemonic.some(word => word.trim().length === 0)
    ? "All seed phrase words are required"
    : undefined;

export const RestoreMnemonic = ({ goToStep }: { goToStep: (step: OnboardingStep) => void }) => {
  const { handleAsyncAction } = useAsyncActionHandler();
  const [mnemonicSize, setMnemonicSize] = useState(24);

  const onSubmit = (words: string[]) =>
    handleAsyncAction(async () => {
      const mnemonic = words.join(" ").trim();
      if (!validateMnemonic(mnemonic)) {
        throw new CustomError("Invalid Mnemonic");
      }
      goToStep({
        type: "nameAccount",
        account: { type: "mnemonic", mnemonic },
      });
      return Promise.resolve();
    });

  const form = useAppForm({
    defaultValues: {
      mnemonic: Array.from({ length: 24 }, () => ""),
    },
    validators: {
      onMount: validateMnemonicWords,
      onChange: validateMnemonicWords,
    },
    onSubmit: async ({ value }) => {
      await onSubmit(value.mnemonic);
    },
  });

  const handleMnemonicSizeChange = (value: string) => {
    const size = Number(value);
    if (!mnemonicSizes.includes(size)) {
      return;
    }

    const currentWords = form.getFieldValue("mnemonic");
    const nextWords = Array.from({ length: size }, (_, index) => currentWords[index] ?? "");
    setMnemonicSize(size);
    form.setFieldValue("mnemonic", nextWords);
  };

  const pasteMnemonic = (mnemonic: string) =>
    handleAsyncAction(() => {
      const words = mnemonic.trim().split(/\s+/);
      if (!mnemonicSizes.includes(words.length)) {
        throw new CustomError(`the mnemonic must be ${mnemonicSizes.join(", ")} words long`);
      }
      const currentWords = form.getFieldValue("mnemonic");
      const nextWords = Array.from(
        { length: mnemonicSize },
        (_, i) => words[i] ?? currentWords[i] ?? ""
      );
      form.setFieldValue("mnemonic", nextWords);
      return Promise.resolve();
    });

  return (
    <ModalContentWrapper
      icon=<KeyIcon width="24px" height="24px" />
      subtitle="Please fill in the Seed Phrase in sequence."
      title="Import Seed Phrase"
    >
      <Box overflowX="hidden">
        <form.AppForm>
          <form
            onSubmit={event => {
              event.preventDefault();
              void form.handleSubmit();
            }}
            style={{ width: "100%" }}
          >
            <VStack width="100%" spacing={4}>
              <Select
                height="48px"
                color={colors.gray[450]}
                data-testid="select"
                icon=<ChevronDownIcon />
                onChange={event => handleMnemonicSizeChange(event.target.value)}
                value={mnemonicSize}
              >
                {[...mnemonicSizes].reverse().map(value => (
                  <option key={value} value={value}>
                    {value} Words
                  </option>
                ))}
              </Select>

              <Grid gridGap={3} gridTemplateColumns="repeat(3, 1fr)" paddingBottom="20px">
                {Array.from({ length: mnemonicSize }, (_, index) => (
                  <GridItem
                    key={index}
                    display="flex"
                    height="38px"
                    padding="4px"
                    fontSize="sm"
                    background={colors.gray[800]}
                    border="1px solid"
                    borderColor={colors.gray[500]}
                    borderRadius="4px"
                  >
                    <Heading
                      width="19px"
                      marginRight="6px"
                      paddingTop="6px"
                      color={colors.gray[400]}
                      textAlign="right"
                      size="sm"
                    >
                      {index + 1}
                    </Heading>

                    <form.AppField name={`mnemonic[${index}]`}>
                      {() => (
                        <MnemonicWordField
                          inputProps={{
                            paddingLeft: "2px",
                            onPaste: event => {
                              event.preventDefault();
                              const pasted = event.clipboardData.getData("text");
                              if (pasted) {
                                void pasteMnemonic(pasted);
                              } else {
                                void navigator.clipboard.readText().then(pasteMnemonic);
                              }
                            },
                            border: "none",
                            paddingRight: "36px",
                            _placeholderShown: {
                              paddingRight: "0",
                            },
                            _placeholder: {
                              fontSize: "sm",
                            },
                            size: "xsmall",
                          }}
                          listProps={{
                            width: "126px",
                            marginTop: "38px",
                            marginLeft: "-5px",
                          }}
                        />
                      )}
                    </form.AppField>
                  </GridItem>
                ))}
              </Grid>
              <FormSubmitButton width="100%" size="lg">
                Continue
              </FormSubmitButton>

              {IS_DEV && (
                <Button
                  width="100%"
                  onClick={() => void pasteMnemonic(mnemonic1)}
                  size="lg"
                  type="button"
                >
                  Enter test mnemonic (Dev only)
                </Button>
              )}
            </VStack>
          </form>
        </form.AppForm>
      </Box>
    </ModalContentWrapper>
  );
};
