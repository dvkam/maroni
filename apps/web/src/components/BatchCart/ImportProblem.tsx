import { Alert, AlertDescription, AlertTitle, Box } from "@maroni/components/ui";
import { type CsvImportProblem, batchCartTexts } from "@maroni/components";

import styles from "./BatchCart.module.css";

/**
 * Why a file was not imported: what to do, then each failing row by its number in the file
 * with the reason. It looks like the check's result, the cart's other report on the batch. The
 * region is on the page before there is anything in it, so a screen reader reads out what
 * arrives.
 */
export const ImportProblem = ({ problem }: { problem: CsvImportProblem | null }) => (
  <Box width="full" role="alert">
    {problem !== null && (
      <Alert borderRadius="8px" addRole={false} data-testid="import-problem" status="error">
        <Box minWidth="0">
          <AlertTitle>{problem.problem}</AlertTitle>
          {problem.rows.length > 0 && (
            <ul className={styles["importRows"]}>
              {problem.rows.map(({ rowNumber, error }) => (
                <li key={rowNumber}>
                  <AlertDescription overflowWrap="anywhere">
                    {batchCartTexts.csvRowError(rowNumber, error)}
                  </AlertDescription>
                </li>
              ))}
            </ul>
          )}
          {problem.moreRows > 0 && (
            <AlertDescription>{batchCartTexts.csvMoreRows(problem.moreRows)}</AlertDescription>
          )}
        </Box>
      </Alert>
    )}
  </Box>
);
