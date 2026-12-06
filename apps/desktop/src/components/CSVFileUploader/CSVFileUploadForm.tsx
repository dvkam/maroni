import {
  Box,
  Button,
  Flex,
  FormControl,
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
import { useDynamicModalContext } from "@maroni/components";
import { type Operation, makeAccountOperations } from "@maroni/core";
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
import { FormProvider, useForm } from "react-hook-form";

import { parseOperation } from "./utils";
import colors from "../../style/colors";
import { OwnedAccountsAutocomplete } from "../AddressAutocomplete";
import { FormErrorMessage } from "../FormErrorMessage";

type FormFields = {
  sender: RawPkh;
  file: FileList;
};

export const CSVFileUploadForm = () => {
  const network = useSelectedNetwork();
  const toast = useToast();
  const getToken = useGetToken();
  const dispatch = useAppDispatch();
  const getAccount = useGetOwnedAccount();
  const getSigner = useGetBestSignerForAccount();
  const { onClose } = useDynamicModalContext();
  const { isLoading, handleAsyncAction } = useAsyncActionHandler();

  const form = useForm<FormFields>({
    mode: "onBlur",
  });
  const {
    handleSubmit,
    formState: { isValid, errors },
  } = form;

  const onSubmit = async ({ file, sender }: FormFields) =>
    handleAsyncAction(async () => {
      const senderAccount = getAccount(sender);
      const csvFile = file[0];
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

      const operations: Operation[] = [];
      for (let i = 0; i < rows.data.length; i++) {
        const row = rows.data[i];
        if (!row) {
          continue;
        }
        try {
          operations.push(parseOperation(senderAccount.address, row, getToken));
        } catch (error: unknown) {
          throw new CustomError(
            `Error at row #${i + 1}: ${error instanceof Error ? error.message : String(error)}`
          );
        }
      }

      await dispatch(
        estimateAndUpdateBatch(
          makeAccountOperations(senderAccount, getSigner(senderAccount), operations),
          network
        )
      );

      toast({ description: "CSV added to batch!", status: "success" });
      onClose();
    });

  return (
    <FormProvider {...form}>
      <ModalContent>
        <form onSubmit={handleSubmit(onSubmit)}>
          <ModalCloseButton />
          <ModalHeader marginBottom="10px" textAlign="center">
            Load CSV file
          </ModalHeader>
          <Text color={colors.gray[400]} textAlign="center" size="sm">
            Select an account and then upload the CSV file.
          </Text>
          <ModalBody>
            <FormControl isInvalid={!!errors.sender} paddingY={5}>
              <OwnedAccountsAutocomplete allowUnknown={false} inputName="sender" label="From" />
              {errors.sender && <FormErrorMessage>{errors.sender.message}</FormErrorMessage>}
            </FormControl>

            <FormControl paddingTop={5} isInvalid={!!errors.file}>
              <FormLabel>Select CSV</FormLabel>
              <Flex>
                <Input
                  padding={2}
                  {...form.register("file", { required: "File is required" })}
                  accept=".csv"
                  type="file"
                  variant="unstyled"
                />
              </Flex>
              {errors.file && (
                <FormErrorMessage marginTop={0}>{errors.file.message}</FormErrorMessage>
              )}
            </FormControl>
          </ModalBody>

          <ModalFooter>
            <Box width="100%">
              <Button
                width="100%"
                marginBottom={2}
                isDisabled={!isValid}
                isLoading={isLoading}
                size="lg"
                type="submit"
              >
                Upload
              </Button>
            </Box>
          </ModalFooter>
        </form>
      </ModalContent>
    </FormProvider>
  );
};
