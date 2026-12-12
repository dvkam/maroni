import { batchCartTexts } from "@maroni/components";
import { Box, Flex, Text } from "@maroni/components/ui";
import { useBatches, useSelectedNetwork } from "@maroni/state";
import { type RawPkh, networkDisplayName } from "@maroni/tezos";
import { useEffect, useId, useRef, useState } from "react";

import { BatchTemplates } from "./BatchTemplates";
import { BatchView } from "./BatchView";
import { CSVFileUploader } from "../../components/CSVFileUploader";
import { NoItems } from "../../components/NoItems";
import { TopBar } from "../../components/TopBar";
import colors from "../../style/colors";

export const BatchPage = () => {
  const batches = useBatches();
  const network = useSelectedNetwork();
  const contentRef = useRef<HTMLDivElement>(null);
  const helpId = useId();
  // The row being edited: one on the whole page, named by its account and its row key.
  const [edited, setEdited] = useState<{ pkh: RawPkh; key: string } | null>(null);

  // When the last row of an account goes, so does the button that had focus; focus then moves to
  // the first button below the top bar instead of falling out of the page.
  const batchCount = batches.length;
  const previousBatchCount = useRef(batchCount);
  useEffect(() => {
    const removed = batchCount < previousBatchCount.current;
    previousBatchCount.current = batchCount;
    const active = document.activeElement;
    if (!removed || (active !== null && active !== document.body && active.isConnected)) {
      return;
    }
    contentRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
  }, [batchCount]);

  return (
    <Flex flexDirection="column" height="100%">
      <TopBar title="Batch" />
      {/* The import's format sits under the row of the page's text and the import button, from
          the page's left edge, at a line length that reads easily. */}
      <Box ref={contentRef} marginY="24px">
        <Flex alignItems="center" gap="16px">
          <Text flex={1} color={colors.gray[400]} size="sm">
            {batches.length > 0 &&
              `Queued on ${networkDisplayName(network)}. Each account signs its operations together, in this order.`}
          </Text>
          <CSVFileUploader describedBy={helpId} />
        </Flex>
        <Text
          id={helpId}
          maxWidth="80ch"
          marginTop="8px"
          color="text.secondary"
          data-testid="csv-format-help"
          size="sm"
        >
          {batchCartTexts.CSV_FORMAT_HELP}
        </Text>
      </Box>
      <Box overflowY="auto" minHeight="80%">
        {batches.length > 0 ? (
          batches.map(batch => {
            const pkh = batch.sender.address.pkh;
            return (
              <BatchView
                key={pkh}
                editedKey={edited?.pkh === pkh ? edited.key : null}
                onEditing={key => setEdited(key === null ? null : { pkh, key })}
                operations={batch}
              />
            );
          })
        ) : (
          <Box height="320px">
            <NoItems
              description={`In a send form, choose ${batchCartTexts.ADD_TO_BATCH}, or import a CSV file or a template. What you queue here is signed in one go.`}
              size="lg"
              title="Your batch is empty"
            />
          </Box>
        )}
        <BatchTemplates />
      </Box>
    </Flex>
  );
};
