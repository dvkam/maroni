import { FormSubmitButton, MnemonicWordField, useAppForm } from "@maroni/components";
import { Box, Button, Text } from "@maroni/components/ui";
import { selectRandomElements } from "@maroni/core";
import { useState } from "react";

import { DoubleCheckmarkIcon } from "../../../assets/icons";
import { IS_DEV } from "../../../env";
import { FieldErrorMessage, FormFieldControl } from "../../FormFields";
import { ModalContentWrapper } from "../ModalContentWrapper";
import { type OnboardingStep, type VerifySeedphraseStep } from "../OnboardingStep";

export const VerifySeedphrase = ({
  goToStep,
  account,
}: {
  goToStep: (step: OnboardingStep) => void;
  account: VerifySeedphraseStep["account"];
}) => {
  const [randomElements] = useState(() => selectRandomElements(account.mnemonic.split(" "), 5));

  const onSubmit = () => goToStep({ type: "nameAccount", account });

  const form = useAppForm({
    defaultValues: {
      words: Array.from({ length: randomElements.length }, () => ""),
    },
    onSubmit,
  });

  return (
    <ModalContentWrapper
      icon=<DoubleCheckmarkIcon />
      subtitle="To verify, please type in the word that corresponds to each sequence number."
      title="Verify Seed Phrase"
    >
      <Box overflowX="hidden" overflowY="auto" width="100%">
        <form.AppForm>
          <form
            onSubmit={event => {
              event.preventDefault();
              void form.handleSubmit();
            }}
          >
            {randomElements.map((item, index) => {
              const validateWord = ({ value }: { value: string }): string | undefined =>
                value !== item.value ? "Word doesn't match" : undefined;

              return (
                <form.AppField
                  key={item.index}
                  name={`words[${index}]`}
                  validators={{
                    onMount: validateWord,
                    onChange: validateWord,
                  }}
                >
                  {() => (
                    <FormFieldControl marginBottom="12px">
                      <Text
                        position="absolute"
                        zIndex={1}
                        width="26px"
                        marginTop="12px"
                        marginLeft="4px"
                        textAlign="right"
                        data-testid="mnemonic-index"
                      >
                        {item.index + 1}
                      </Text>

                      <Box width="100%">
                        <MnemonicWordField
                          inputProps={{
                            paddingLeft: "36px",
                            size: "md",
                            height: "48px",
                          }}
                          listProps={{
                            marginTop: "6px",
                          }}
                        />
                      </Box>
                      <FieldErrorMessage />
                    </FormFieldControl>
                  )}
                </form.AppField>
              );
            })}
            <FormSubmitButton width="100%" marginTop="20px" size="lg">
              Continue
            </FormSubmitButton>

            {IS_DEV && (
              <Button width="100%" marginTop="12px" onClick={onSubmit} size="lg" type="button">
                Bypass (Dev only)
              </Button>
            )}
          </form>
        </form.AppForm>
      </Box>
    </ModalContentWrapper>
  );
};
