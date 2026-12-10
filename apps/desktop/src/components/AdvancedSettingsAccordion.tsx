import { useFormSelector, useTypedAppFormContext } from "@maroni/components";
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
import { type Estimation, TEZ_DECIMALS, mutezToTez, tezToMutez } from "@maroni/tezos";
import { type ChangeEvent, useState } from "react";

import { FormFieldControl, FormNumberInput } from "./FormFields";
import { getSmallestUnit, makeValidateDecimals } from "./SendFlow/utils";
import colors from "../style/colors";

type AdvancedSettingsAccordionProps = {
  index?: number;
};

const validateRequiredNumber = ({ value }: { value: number }): string | undefined =>
  typeof value === "number" && Number.isFinite(value) ? undefined : "Required";

export const AdvancedSettingsAccordion = ({ index = 0 }: AdvancedSettingsAccordionProps) => {
  const form = useTypedAppFormContext({
    defaultValues: { executeParams: [] as Estimation[] },
  });

  const fee = useFormSelector(form.store, state => state.values.executeParams[index]?.fee ?? 0);

  const [tezFee, setTezFee] = useState<string>(() => mutezToTez(fee).toFixed());

  const handleFeeChange = (event: ChangeEvent<HTMLInputElement>) => {
    const newFeeValue = event.target.value;

    if (makeValidateDecimals(TEZ_DECIMALS)(newFeeValue) === true) {
      setTezFee(newFeeValue);

      if (newFeeValue) {
        form.setFieldValue(`executeParams[${index}].fee`, tezToMutez(newFeeValue).toNumber());
      }
    }
  };

  return (
    <Accordion marginTop="16px" allowToggle>
      <AccordionItem background={colors.gray[800]} border="none" borderRadius="8px">
        <AccordionButton>
          <Heading flex="1" textAlign="left" marginY="10px" size="md">
            Advanced
          </Heading>
          <AccordionIcon />
        </AccordionButton>
        <AccordionPanel gap="16px" display="flex">
          <FormControl>
            <FormLabel fontSize="14px">Fee</FormLabel>
            <InputGroup>
              <Input
                paddingRight="28px"
                fontSize="14px"
                onBlur={() => setTezFee(mutezToTez(fee).toFixed())}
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
          <form.AppField
            name={`executeParams[${index}].gasLimit`}
            validators={{
              onMount: validateRequiredNumber,
              onChange: validateRequiredNumber,
            }}
          >
            {() => (
              <FormFieldControl>
                <FormLabel fontSize="14px">Gas Limit</FormLabel>
                <FormNumberInput placeholder="0" />
              </FormFieldControl>
            )}
          </form.AppField>
          <form.AppField
            name={`executeParams[${index}].storageLimit`}
            validators={{
              onMount: validateRequiredNumber,
              onChange: validateRequiredNumber,
            }}
          >
            {() => (
              <FormFieldControl>
                <FormLabel fontSize="14px">Storage Limit</FormLabel>
                <FormNumberInput placeholder="0" />
              </FormFieldControl>
            )}
          </form.AppField>
        </AccordionPanel>
      </AccordionItem>
    </Accordion>
  );
};
