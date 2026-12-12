import {
  Accordion,
  AccordionButton,
  AccordionIcon,
  AccordionItem,
  AccordionPanel,
  FormControl,
  FormLabel,
  Heading,
  Input,
  InputGroup,
  InputRightElement,
} from "@maroni/components/ui";
import { type AnyFieldApi, useFormSelector } from "@maroni/components";
import { TEZ_DECIMALS, mutezToTez, tezToMutez } from "@maroni/tezos";
import { type ChangeEvent, useState } from "react";

import { useColor } from "../../styles/useColor";
import { useDynamicFormContext } from "../form/useDynamicFormContext";
import { getSmallestUnit, makeValidateDecimals } from "../SendFlow/utils";

type AdvancedSettingsAccordionProps = {
  index?: number;
};

const FeeInput = ({ field }: { field: AnyFieldApi }) => {
  const rawFee = useFormSelector(field.store, state => state.value);
  const numericFee = typeof rawFee === "number" ? rawFee : 0;
  const [tezFee, setTezFee] = useState<string>(() => mutezToTez(numericFee).toFixed());

  const handleFeeChange = (event: ChangeEvent<HTMLInputElement>) => {
    const newFeeValue = event.target.value;

    if (makeValidateDecimals(TEZ_DECIMALS)(newFeeValue) === true) {
      setTezFee(newFeeValue);

      if (newFeeValue) {
        field.handleChange(tezToMutez(newFeeValue).toNumber());
      }
    }
  };

  return (
    <FormControl>
      <FormLabel fontSize="14px">Fee</FormLabel>
      <InputGroup>
        {/* 16px, as the limits beside it: a phone's browser zooms into a smaller field. */}
        <Input
          paddingRight="28px"
          onBlur={() => {
            const current = field.store.state.value;
            setTezFee(mutezToTez(typeof current === "number" ? current : 0).toFixed());
            field.handleBlur();
          }}
          onChange={handleFeeChange}
          placeholder="0.000000"
          step={getSmallestUnit(TEZ_DECIMALS)}
          type="number"
          value={tezFee}
        />
        <InputRightElement
          width="44px"
          maxWidth="fit-content"
          height="46px"
          paddingRight="12px"
          children="XTZ"
        />
      </InputGroup>
    </FormControl>
  );
};

const LimitInput = ({ field, label }: { field: AnyFieldApi; label: string }) => {
  const form = useDynamicFormContext();
  const rawValue = useFormSelector(field.store, state => state.value);
  const isTouched = useFormSelector(
    field.store,
    state => state.meta.isTouched || state.meta.isBlurred
  );
  const hasErrors = useFormSelector(field.store, state => state.meta.errors.length > 0);
  const hasSubmitted = useFormSelector(form.store, state => state.submissionAttempts > 0);
  const isInvalid = (isTouched || hasSubmitted) && hasErrors;

  const displayValue = typeof rawValue === "number" && !Number.isNaN(rawValue) ? rawValue : "";

  return (
    <FormControl isInvalid={isInvalid}>
      <FormLabel fontSize="14px">{label}</FormLabel>
      <Input
        name={field.name}
        onBlur={field.handleBlur}
        onChange={event => {
          const text = event.target.value;
          field.handleChange(text === "" ? Number.NaN : Number(text));
        }}
        placeholder="0"
        type="number"
        value={displayValue}
      />
    </FormControl>
  );
};

const validateRequiredNumber = ({ value }: { value: unknown }) =>
  typeof value === "number" && !Number.isNaN(value) ? undefined : "Required";

export const AdvancedSettingsAccordion = ({ index = 0 }: AdvancedSettingsAccordionProps) => {
  const form = useDynamicFormContext();
  const color = useColor();

  return (
    <Accordion width="full" marginTop="16px" allowToggle>
      <AccordionItem background={color("100")} border="none" borderRadius="8px">
        <AccordionButton borderRadius="full">
          <Heading flex="1" textAlign="left" marginY="10px" size="md">
            Advanced
          </Heading>
          <AccordionIcon />
        </AccordionButton>
        <AccordionPanel
          flexDirection={{ base: "column", md: "row" }}
          gap="16px"
          display="flex"
          padding="16px"
        >
          <form.Field name={`executeParams[${index}].fee`}>
            {field => <FeeInput field={field} />}
          </form.Field>
          <form.Field
            name={`executeParams[${index}].gasLimit`}
            validators={{
              onMount: validateRequiredNumber,
              onChange: validateRequiredNumber,
            }}
          >
            {field => <LimitInput field={field} label="Gas limit" />}
          </form.Field>
          <form.Field
            name={`executeParams[${index}].storageLimit`}
            validators={{
              onMount: validateRequiredNumber,
              onChange: validateRequiredNumber,
            }}
          >
            {field => <LimitInput field={field} label="Storage limit" />}
          </form.Field>
        </AccordionPanel>
      </AccordionItem>
    </Accordion>
  );
};
