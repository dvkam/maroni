import { batchCartTexts, useDynamicModalContext } from "@maroni/components";
import {
  Button,
  FormControl,
  FormLabel,
  Heading,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Select,
  Text,
  useToast,
} from "@maroni/components/ui";
import {
  type BatchTemplate,
  operationsText,
  useAllAccounts,
  useGetBestSignerForAccount,
  useLoadTemplateIntoBatch,
} from "@maroni/state";
import { formatPkh } from "@maroni/tezos";
import { useId, useRef, useState } from "react";

import { FormErrorMessage } from "../../components/FormErrorMessage";

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "This template could not be loaded.";

/**
 * Adds a template's operations to the batch of the account chosen here: the batch page shows
 * every account's batch, so it has no account of its own to load into.
 */
export const LoadTemplateModal = ({ template }: { template: BatchTemplate }) => {
  const accounts = useAllAccounts();
  const load = useLoadTemplateIntoBatch();
  const getSigner = useGetBestSignerForAccount();
  const toast = useToast();
  const { onClose } = useDynamicModalContext();
  const selectRef = useRef<HTMLSelectElement>(null);
  const problemId = useId();
  const [pkh, setPkh] = useState(accounts[0]?.address.pkh ?? "");
  const [refusal, setRefusal] = useState<string | null>(null);

  const onSubmit = () => {
    const account = accounts.find(candidate => candidate.address.pkh === pkh);
    if (account === undefined) {
      return;
    }
    try {
      load(template.id, account, getSigner(account));
    } catch (error) {
      setRefusal(errorMessage(error));
      selectRef.current?.focus();
      return;
    }
    toast({
      description: batchCartTexts.templateLoaded(
        template.name,
        template.operations.length,
        account.label
      ),
      status: "success",
    });
    onClose();
  };

  return (
    <ModalContent initialFocus={selectRef}>
      <form
        noValidate
        onSubmit={event => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <ModalCloseButton />
        <ModalHeader marginBottom="10px" textAlign="center">
          <Heading>{batchCartTexts.loadTemplateLabel(template.name)}</Heading>
        </ModalHeader>
        <Text color="text.secondary" textAlign="center" size="sm">
          {`${operationsText(template.operations.length)}, added after what the account has queued.`}
        </Text>
        <ModalBody>
          <FormControl isInvalid={refusal !== null}>
            <FormLabel>Account</FormLabel>
            <Select
              ref={selectRef}
              aria-describedby={refusal === null ? undefined : problemId}
              onChange={event => {
                setPkh(event.target.value);
                setRefusal(null);
              }}
              value={pkh}
            >
              {accounts.map(account => (
                <option key={account.address.pkh} value={account.address.pkh}>
                  {`${account.label} (${formatPkh(account.address.pkh)})`}
                </option>
              ))}
            </Select>
            <div role="alert">
              {refusal !== null && <FormErrorMessage id={problemId}>{refusal}</FormErrorMessage>}
            </div>
          </FormControl>
        </ModalBody>
        <ModalFooter>
          <Button width="100%" size="lg" type="submit" variant="primary">
            {batchCartTexts.LOAD_TEMPLATE}
          </Button>
        </ModalFooter>
      </form>
    </ModalContent>
  );
};
