import { Button, Icon, Text } from "@maroni/components/ui";
import {
  type CsvImportProblem,
  batchCartTexts,
  csvFileProblem,
  importBatchCsvRows,
} from "@maroni/components";
import { type Account, makeAccountOperations } from "@maroni/core";
import {
  batchesActions,
  useAppDispatch,
  useAsyncActionHandler,
  useGetBestSignerForAccount,
  useGetToken,
  useSelectedNetwork,
} from "@maroni/state";
import { useCustomToast } from "@maroni/utils";
import { type ChangeEvent, useId, useState } from "react";

import styles from "./BatchCart.module.css";
import { ImportProblem } from "./ImportProblem";
import { FileUploadIcon } from "../../assets/icons";

/**
 * Adds the transfers of a CSV file to the batch of `account`, all of them or, if any row cannot
 * be used, none. The file input is the control itself, labelled as a button, so a keyboard and
 * the machine interface reach the same element a click does.
 */
export const CsvImport = ({ account }: { account: Account }) => {
  const helpId = useId();
  const network = useSelectedNetwork();
  const getToken = useGetToken();
  const getSigner = useGetBestSignerForAccount();
  const dispatch = useAppDispatch();
  const toast = useCustomToast();
  const { isLoading, handleAsyncAction } = useAsyncActionHandler();
  const [problem, setProblem] = useState<CsvImportProblem | null>(null);

  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    // Choosing the same file again, once it is fixed, is a change too.
    input.value = "";
    if (file === undefined) {
      return;
    }
    void handleAsyncAction(async () => {
      const refused = csvFileProblem(file);
      if (refused !== undefined) {
        setProblem(refused);
        return;
      }
      const { readCsvFile } = await import("./readCsvFile");
      const { rows, errors } = await readCsvFile(file);
      const outcome = importBatchCsvRows(rows, errors, { sender: account.address, getToken });
      if (!outcome.ok) {
        setProblem(outcome);
        return;
      }
      setProblem(null);
      // Added as they are: the batch's Check and Sign ask the node about the whole batch, and
      // point at the row it refuses, where it can be edited.
      dispatch(
        batchesActions.add({
          operations: makeAccountOperations(account, getSigner(account), [...outcome.operations]),
          network,
        })
      );
      toast({
        description: batchCartTexts.csvImported(
          outcome.operations.length,
          file.name,
          account.label
        ),
        status: "success",
      });
    });
  };

  return (
    <div className={styles["import"]}>
      <Button
        as="label"
        className={styles["fileButton"]}
        height="44px"
        data-busy={isLoading ? "" : undefined}
        size="md"
        variant="tertiary"
      >
        <input
          className={styles["fileInput"]}
          accept=".csv,text/csv"
          aria-describedby={helpId}
          disabled={isLoading}
          onChange={onChange}
          type="file"
        />
        <Icon as={FileUploadIcon} boxSize="18px" aria-hidden="true" />
        {batchCartTexts.IMPORT_CSV_LABEL}
      </Button>
      <Text id={helpId} maxWidth="65ch" color="text.secondary" lineHeight="1.5" size="sm">
        {batchCartTexts.CSV_FORMAT_HELP} {`Transfers are added to the batch of ${account.label}.`}
      </Text>
      <ImportProblem problem={problem} />
    </div>
  );
};
