import { type CsvImportProblem, batchCartTexts } from "@maroni/components";
import { Box, Text } from "@maroni/components/ui";

import styles from "./CSVFileUploader.module.css";
import { WarningIcon } from "../../assets/icons";

/**
 * Why a file was not imported: what to do, then each failing row by its number in the file
 * with the reason. It looks like the batch check's result, the page's other report on a batch.
 * The region is on the page before there is anything in it, so a screen reader reads out what
 * arrives.
 */
export const ImportProblem = ({ problem }: { problem: CsvImportProblem | null }) => (
  <div role="alert">
    {problem !== null && (
      <div className={styles["problem"]} data-testid="import-problem">
        <WarningIcon width="18px" height="18px" flexShrink={0} marginTop="2px" aria-hidden="true" />
        <Box minWidth="0">
          <Text fontWeight="600">{problem.problem}</Text>
          {problem.rows.length > 0 && (
            <ul className={styles["rows"]}>
              {problem.rows.map(({ rowNumber, error }) => (
                <li key={rowNumber}>{batchCartTexts.csvRowError(rowNumber, error)}</li>
              ))}
            </ul>
          )}
          {problem.moreRows > 0 && (
            <Text marginTop="4px" color="text.secondary" size="sm">
              {batchCartTexts.csvMoreRows(problem.moreRows)}
            </Text>
          )}
        </Box>
      </div>
    )}
  </div>
);
