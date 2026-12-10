import {
  Accordion,
  AccordionButton,
  AccordionIcon,
  AccordionItem,
  AccordionPanel,
  Button,
  Center,
  Flex,
  Grid,
  Heading,
  Icon,
  type InputProps,
  Text,
  useBreakpointValue,
} from "@maroni/components/ui";
import {
  FormSubmitButton,
  MnemonicWordField,
  useAppForm,
  useDynamicModalContext,
  useFormSelector,
  useMultiFormStore,
  useToggleMnemonic,
} from "@maroni/components";
import { useAsyncActionHandler } from "@maroni/state";
import { CustomError } from "@maroni/utils";
import { validateMnemonic } from "bip39";
import { useState } from "react";

import { CloseIcon, EyeIcon, EyeOffIcon, PasteIcon } from "../../../assets/icons";
import { useColor } from "../../../styles/useColor";
import { trackOnboardingEvent } from "../../../utils/analytics";
import { MnemonicWord } from "../../MnemonicWord";
import { RadioButtons } from "../../RadioButtons";
import { SetupPassword } from "../SetupPassword";

const MNEMONIC_SIZE_OPTIONS = [12, 15, 18, 21, 24];
const MNEMONIC_SIZE_MAX = 24;

type FormValues = {
  mnemonicSize: number;
  mnemonic: { val: string }[];
};

const getEmptyValue = (mnemonicSize: number) =>
  Array.from({ length: mnemonicSize }, () => ({ val: "" }));

const validateMnemonicFields = ({ value }: { value: FormValues }) =>
  value.mnemonic.length > 0 && value.mnemonic.every(word => word.val.trim().length > 0)
    ? undefined
    : "All words are required";

export const SeedPhraseTab = () => {
  const color = useColor();
  const { handleAsyncAction, isLoading } = useAsyncActionHandler();
  const draft = useMultiFormStore();
  const { openWith } = useDynamicModalContext();
  const [showBlur, setShowBlur] = useState(true);
  const { isVisible, toggleMnemonic } = useToggleMnemonic();
  const [expandedIndex, setExpandedIndex] = useState<number | number[]>(-1);

  const form = useAppForm({
    defaultValues: draft.mergeDefaults<FormValues>({
      mnemonicSize: MNEMONIC_SIZE_MAX,
      mnemonic: getEmptyValue(MNEMONIC_SIZE_MAX),
    }),
    validators: {
      onMount: validateMnemonicFields,
      onChange: validateMnemonicFields,
    },
    onSubmit: async ({ value }) => {
      draft.commit(value);
      await handleAsyncAction(async () => {
        if (!validateMnemonic(value.mnemonic.map(({ val }) => val).join(" "))) {
          throw new CustomError("Invalid Mnemonic");
        }

        trackOnboardingEvent("proceed_with_mnemonic");
        return openWith(<SetupPassword mode="mnemonic" />);
      });
    },
  });

  const mnemonicSize = useFormSelector(form.store, state => state.values.mnemonicSize);
  const fieldsCount = useFormSelector(form.store, state => state.values.mnemonic.length);

  const changeMnemonicSize = (newSize: number) => {
    const current = form.store.state.values.mnemonic;
    const next =
      newSize > current.length
        ? [...current, ...getEmptyValue(newSize - current.length)]
        : current.slice(0, newSize);

    form.setFieldValue("mnemonic", next);
    form.setFieldValue("mnemonicSize", newSize);

    // Close the accordion
    setExpandedIndex(-1);
  };

  const pasteMnemonic = (mnemonic: string) =>
    handleAsyncAction(async () => {
      const words = mnemonic.trim().split(" "); // trim here. otherwise the last word is ''

      if (!MNEMONIC_SIZE_OPTIONS.includes(words.length)) {
        throw new CustomError(
          `the mnemonic must be ${MNEMONIC_SIZE_OPTIONS.join(", ")} words long`
        );
      }

      form.setFieldValue("mnemonicSize", words.length);
      form.setFieldValue(
        "mnemonic",
        words.map(word => ({ val: word.trim() }))
      );
      setExpandedIndex(-1);
      return Promise.resolve();
    });

  const clearAll = () => form.setFieldValue("mnemonic", getEmptyValue(mnemonicSize));

  const onPaste: InputProps["onPaste"] = event => {
    event.preventDefault();
    void pasteMnemonic(event.clipboardData.getData("text/plain"));
  };

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        void pasteMnemonic(text);
      }
    } catch (error) {
      console.error("Failed to read clipboard:", error);
    }
  };

  const indexProps = {
    fontSize: { base: "12px", md: "14px" },
  };

  const lastRowSize = useBreakpointValue({ md: fieldsCount % 4 }) || 0;
  const indices = Array.from({ length: fieldsCount }, (_, i) => i);

  const renderWord = (index: number, maxWidth?: string) => (
    <MnemonicWord
      key={index}
      {...(maxWidth !== undefined ? { maxWidth } : {})}
      index={index}
      indexProps={indexProps}
    >
      <form.AppField name={`mnemonic[${index}].val`}>
        {() => (
          <MnemonicWordField
            inputProps={{
              onPaste,
              variant: "mnemonic",
              placeholder: `word #${index + 1}`,
              height: "40px",
              type: isVisible ? "text" : "password",
            }}
          />
        )}
      </form.AppField>
    </MnemonicWord>
  );

  return (
    <form.AppForm>
      <form
        onSubmit={event => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <Flex flexDirection="column">
          <Accordion allowToggle index={expandedIndex} onChange={setExpandedIndex}>
            <AccordionItem>
              <AccordionButton
                justifyContent="center"
                gap="10px"
                color={color("900")}
                borderBottom="1px solid"
                borderBottomColor={color("100")}
                _expanded={{ borderBottomColor: "transparent" }}
              >
                <Heading size="md">{mnemonicSize} word seed phrase</Heading>
                <AccordionIcon />
              </AccordionButton>

              <AccordionPanel>
                <Flex gap="8px">
                  <RadioButtons
                    inputName="mnemonicSize"
                    onSelect={changeMnemonicSize}
                    options={MNEMONIC_SIZE_OPTIONS}
                  />
                </Flex>
              </AccordionPanel>
            </AccordionItem>
          </Accordion>

          <Grid
            position="relative"
            gridRowGap="8px"
            gridColumnGap="8px"
            gridTemplateColumns={{ base: "repeat(3, 1fr)", md: "repeat(4, 1fr)" }}
            marginTop="36px"
          >
            {showBlur && (
              <Flex
                position="absolute"
                zIndex={2}
                alignItems="center"
                justifyContent="center"
                flexDirection="column"
                justifySelf="center"
                alignSelf="center"
                gap="4px"
                width="105%"
                height="105%"
                cursor="pointer"
                backdropFilter="blur(5px)"
                data-maroni-control="Show seed phrase form"
                onClick={() => setShowBlur(false)}
              >
                <Text color={color("900")} fontSize="16px">
                  Be sure no one is looking
                </Text>
                <Text color={color("700")} fontSize="14px">
                  Click to proceed
                </Text>
              </Flex>
            )}

            {indices.slice(0, mnemonicSize - lastRowSize).map(index => renderWord(index))}
          </Grid>

          <Center gap="8px" marginTop="16px">
            {indices.slice(fieldsCount - lastRowSize).map(index => renderWord(index, "114px"))}
          </Center>

          <Flex flexWrap="nowrap" gap="8px" marginTop="12px">
            <Button
              gap="8px"
              width="full"
              fontSize="14px"
              data-testid="paste-button"
              isDisabled={showBlur}
              onClick={handlePaste}
              variant="ghost"
            >
              <Icon as={PasteIcon} boxSize="18px" color={color("400")} />
              Paste
            </Button>
            <Button
              gap="8px"
              width="full"
              fontSize="14px"
              isDisabled={showBlur}
              onClick={toggleMnemonic}
              variant="ghost"
            >
              <Icon as={isVisible ? EyeOffIcon : EyeIcon} boxSize="18px" color={color("400")} />
              {isVisible ? "Hide" : "Show"}
            </Button>
            <Button
              gap="8px"
              width="full"
              fontSize="14px"
              isDisabled={showBlur}
              onClick={clearAll}
              variant="ghost"
            >
              <Icon as={CloseIcon} boxSize="18px" color={color("400")} />
              Clear
            </Button>
          </Flex>

          <FormSubmitButton marginTop="12px" isLoading={isLoading} variant="primary">
            Next
          </FormSubmitButton>
        </Flex>
      </form>
    </form.AppForm>
  );
};
