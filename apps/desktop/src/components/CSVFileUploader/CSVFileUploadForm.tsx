import {
  type CsvImportProblem,
  FormSubmitButton,
  batchCartTexts,
  csvFileProblem,
  importBatchCsvRows,
  useAppForm,
  useDynamicModalContext,
} from "@maroni/components";
import {
  Box,
  Flex,
  FormLabel,
  Heading,
  Input,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Text,
  useToast,
} from "@maroni/components/ui";
import { makeAccountOperations } from "@maroni/core";
import {
  batchesActions,
  useAppDispatch,
  useAsyncActionHandler,
  useGetBestSignerForAccount,
  useGetOwnedAccount,
  useGetToken,
  useSelectedNetwork,
} from "@maroni/state";
import { type RawPkh } from "@maroni/tezos";
import { useId, useState } from "react";

import { ImportProblem } from "./ImportProblem";
import { readCsvFile } from "./readCsvFile";
import { OwnedAccountsAutocomplete } from "../AddressAutocomplete";
import { FieldErrorMessage, FormFieldControl, validateAddress } from "../FormFields";

type FormFields = {
  sender: RawPkh;
  file: FileList | null;
};

const validateFile = ({ value }: { value: FileList | null }): string | undefined =>
  !value || value.length === 0 ? "File is required" : undefined;

/**
 * Adds the transfers of a CSV file to the batch of the account chosen here, all of them or, if
 * any row cannot be used, none; the dialog then says which rows and why, and keeps the file
 * chosen for when it is fixed.
 */
export const CSVFileUploadForm = () => {
  const network = useSelectedNetwork();
  const toast = useToast();
  const getToken = useGetToken();
  const dispatch = useAppDispatch();
  const getAccount = useGetOwnedAccount();
  const getSigner = useGetBestSignerForAccount();
  const { onClose } = useDynamicModalContext();
  const { isLoading, handleAsyncAction } = useAsyncActionHandler();
  const helpId = useId();
  const [problem, setProblem] = useState<CsvImportProblem | null>(null);

  const onSubmit = async ({ file, sender }: FormFields) =>
    handleAsyncAction(async () => {
      const senderAccount = getAccount(sender);
      const csvFile = file?.[0];
      if (csvFile === undefined) {
        return;
      }
      const refused = csvFileProblem(csvFile);
      if (refused !== undefined) {
        setProblem(refused);
        return;
      }
      const { rows, errors } = await readCsvFile(csvFile);
      const outcome = importBatchCsvRows(rows, errors, {
        sender: senderAccount.address,
        getToken,
      });
      if (!outcome.ok) {
        setProblem(outcome);
        return;
      }
      // Added as they are: the batch's Check and Submit ask the node about the whole batch, and
      // point at the row it refuses, where it can be edited.
      dispatch(
        batchesActions.add({
          operations: makeAccountOperations(senderAccount, getSigner(senderAccount), [
            ...outcome.operations,
          ]),
          network,
        })
      );
      toast({
        description: batchCartTexts.csvImported(
          outcome.operations.length,
          csvFile.name,
          senderAccount.label
        ),
        status: "success",
      });
      onClose();
    });

  const form = useAppForm({
    defaultValues: {
      sender: "",
      file: null,
    } as FormFields,
    onSubmit: async ({ value }) => {
      await onSubmit(value);
    },
  });

  return (
    <form.AppForm>
      <ModalContent>
        <form
          onSubmit={event => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <ModalCloseButton />
          <ModalHeader marginBottom="10px" textAlign="center">
            <Heading>{batchCartTexts.IMPORT_CSV_LABEL}</Heading>
          </ModalHeader>
          <Text color="text.secondary" textAlign="center" size="sm">
            Choose the account that sends the transfers, then the file.
          </Text>
          <ModalBody>
            <form.AppField
              name="sender"
              validators={{
                onMount: ({ value }) => validateAddress(value),
                onChange: ({ value }) => validateAddress(value),
              }}
            >
              {() => (
                <FormFieldControl paddingY={5}>
                  <OwnedAccountsAutocomplete allowUnknown={false} label="From" />
                  <FieldErrorMessage />
                </FormFieldControl>
              )}
            </form.AppField>

            <form.AppField
              name="file"
              validators={{
                onMount: validateFile,
                onChange: validateFile,
              }}
            >
              {field => (
                <FormFieldControl paddingTop={5}>
                  <FormLabel>CSV file</FormLabel>
                  <Text id={helpId} marginBottom="8px" color="text.secondary" size="sm">
                    {batchCartTexts.CSV_FORMAT_HELP}
                  </Text>
                  <Flex>
                    <Input
                      padding={2}
                      accept=".csv,text/csv"
                      aria-describedby={helpId}
                      name={field.name}
                      onBlur={() => field.handleBlur()}
                      onChange={event => {
                        setProblem(null);
                        field.handleChange(event.target.files);
                      }}
                      type="file"
                      variant="unstyled"
                    />
                  </Flex>
                  <FieldErrorMessage marginTop={0} />
                </FormFieldControl>
              )}
            </form.AppField>
            <ImportProblem problem={problem} />
          </ModalBody>

          <ModalFooter>
            <Box width="100%">
              <FormSubmitButton
                width="100%"
                marginBottom={2}
                isLoading={isLoading}
                size="lg"
                variant="primary"
              >
                Import
              </FormSubmitButton>
            </Box>
          </ModalFooter>
        </form>
      </ModalContent>
    </form.AppForm>
  );
};
