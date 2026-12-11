import { FormSubmitButton, useAppForm, useDynamicModalContext } from "@maroni/components";
import {
  Box,
  Flex,
  FormLabel,
  Input,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Text,
  useToast,
} from "@maroni/components/ui";
import { makeAccountOperations, parseBatchCsvRows } from "@maroni/core";
import {
  estimateAndUpdateBatch,
  useAppDispatch,
  useAsyncActionHandler,
  useGetBestSignerForAccount,
  useGetOwnedAccount,
  useGetToken,
  useSelectedNetwork,
} from "@maroni/state";
import { type RawPkh } from "@maroni/tezos";
import { CustomError } from "@maroni/utils";
import Papa, { type ParseResult } from "papaparse";

import colors from "../../style/colors";
import { OwnedAccountsAutocomplete } from "../AddressAutocomplete";
import { FieldErrorMessage, FormFieldControl, validateAddress } from "../FormFields";

type FormFields = {
  sender: RawPkh;
  file: FileList | null;
};

const validateFile = ({ value }: { value: FileList | null }): string | undefined =>
  !value || value.length === 0 ? "File is required" : undefined;

export const CSVFileUploadForm = () => {
  const network = useSelectedNetwork();
  const toast = useToast();
  const getToken = useGetToken();
  const dispatch = useAppDispatch();
  const getAccount = useGetOwnedAccount();
  const getSigner = useGetBestSignerForAccount();
  const { onClose } = useDynamicModalContext();
  const { isLoading, handleAsyncAction } = useAsyncActionHandler();

  const onSubmit = async ({ file, sender }: FormFields) =>
    handleAsyncAction(async () => {
      const senderAccount = getAccount(sender);
      const csvFile = file?.[0];
      if (!csvFile) {
        throw new CustomError("No csv file selected");
      }
      const rows = await new Promise<ParseResult<string[]>>(resolve => {
        Papa.parse(csvFile, { skipEmptyLines: true, complete: resolve });
      });
      if (rows.errors.length > 0) {
        throw new CustomError(
          "Error loading csv file: " + rows.errors.map(e => e.message).join(", ")
        );
      }

      const { operations, errors } = parseBatchCsvRows(rows.data, {
        sender: senderAccount.address,
        getToken,
      });
      const [firstError] = errors;
      if (firstError !== undefined) {
        // Nothing is added unless every row is usable.
        const others = errors.length - 1;
        throw new CustomError(
          `Error at row #${firstError.rowNumber}: ${firstError.error}` +
            (others > 0 ? ` (and in ${others} more ${others === 1 ? "row" : "rows"})` : "")
        );
      }

      await dispatch(
        estimateAndUpdateBatch(
          makeAccountOperations(senderAccount, getSigner(senderAccount), [...operations]),
          network
        )
      );

      toast({ description: "CSV added to batch!", status: "success" });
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
            Load CSV file
          </ModalHeader>
          <Text color={colors.gray[400]} textAlign="center" size="sm">
            Select an account and then upload the CSV file.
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
                  <FormLabel>Select CSV</FormLabel>
                  <Flex>
                    <Input
                      padding={2}
                      accept=".csv"
                      name={field.name}
                      onBlur={() => field.handleBlur()}
                      onChange={event => field.handleChange(event.target.files)}
                      type="file"
                      variant="unstyled"
                    />
                  </Flex>
                  <FieldErrorMessage marginTop={0} />
                </FormFieldControl>
              )}
            </form.AppField>
          </ModalBody>

          <ModalFooter>
            <Box width="100%">
              <FormSubmitButton width="100%" marginBottom={2} isLoading={isLoading} size="lg">
                Upload
              </FormSubmitButton>
            </Box>
          </ModalFooter>
        </form>
      </ModalContent>
    </form.AppForm>
  );
};
