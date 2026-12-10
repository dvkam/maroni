import {
  Accordion,
  AccordionButton,
  AccordionIcon,
  AccordionItem,
  AccordionPanel,
  Button,
  Flex,
  FormControl,
  FormLabel,
  Heading,
  Input,
  InputGroup,
  InputRightElement,
  Text,
} from "@maroni/components/ui";
import { type AnyFieldApi, useFormSelector } from "@maroni/components";

import { useColor } from "../../../styles/useColor";
import { FormFieldControl } from "../../form/FormFieldControl";
import { useDynamicFormContext } from "../../form/useDynamicFormContext";
import { RadioButtons } from "../../RadioButtons";

export const CURVES = ["ed25519", "secp256k1", "p256"];

const DerivationPathField = ({ field }: { field: AnyFieldApi }) => {
  const form = useDynamicFormContext();
  const raw = useFormSelector(field.store, state => state.value);
  const value = typeof raw === "string" ? raw : "";

  return (
    <FormFieldControl name="derivationPath">
      <FormLabel>Derivation path</FormLabel>

      <InputGroup>
        <Input
          name={field.name}
          onBlur={field.handleBlur}
          onChange={event => field.handleChange(event.target.value)}
          placeholder="m/44'/1729'/?'/0' (default)"
          value={value}
        />
        <InputRightElement>
          <Button
            marginRight="10px"
            borderRadius="4px"
            onClick={() => form.resetField("derivationPath")}
            size="sm"
            variant="inputElement"
          >
            Reset
          </Button>
        </InputRightElement>
      </InputGroup>
    </FormFieldControl>
  );
};

const validateDerivationPath = ({ value }: { value: unknown }) =>
  typeof value === "string" && value.length > 0 ? undefined : "Derivation path is required";

export const AdvancedAccountSettings = () => {
  const color = useColor();
  const form = useDynamicFormContext();

  return (
    <Accordion marginTop="6px" allowToggle data-testid="advanced-section">
      <AccordionItem>
        <AccordionButton
          justifyContent="center"
          color={color("900")}
          borderBottom="1px solid"
          borderBottomColor={color("100")}
          _expanded={{ borderBottomColor: "transparent" }}
        >
          <Heading size="md">Advanced</Heading>
          <AccordionIcon />
        </AccordionButton>

        <AccordionPanel>
          <Flex flexDirection="column" gap="24px">
            <FormControl>
              <FormLabel>Elliptic curve</FormLabel>
              <Flex gap="8px">
                <RadioButtons fontSize="sm" fontWeight="400" inputName="curve" options={CURVES} />
              </Flex>
              <Text marginTop="8px" color={color("600")} fontSize="xs">
                For tz4 (BLS) or tz5 (Post-Quantum) accounts, import via Secret Key.
              </Text>
            </FormControl>

            <form.Field
              name="derivationPath"
              validators={{
                onMount: validateDerivationPath,
                onChange: validateDerivationPath,
              }}
            >
              {field => <DerivationPathField field={field} />}
            </form.Field>
          </Flex>
        </AccordionPanel>
      </AccordionItem>
    </Accordion>
  );
};
