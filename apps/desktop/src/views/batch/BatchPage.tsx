import { Box, Flex, Text } from "@maroni/components/ui";
import { useBatches, useSelectedNetwork } from "@maroni/state";
import { networkDisplayName } from "@maroni/tezos";
import { useEffect, useRef } from "react";

import { BatchView } from "./BatchView";
import { CSVFileUploader } from "../../components/CSVFileUploader";
import { NoItems } from "../../components/NoItems";
import { TopBar } from "../../components/TopBar";
import colors from "../../style/colors";

export const BatchPage = () => {
  const batches = useBatches();
  const network = useSelectedNetwork();
  const contentRef = useRef<HTMLDivElement>(null);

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
      <Flex ref={contentRef} alignItems="center" gap="16px" marginY="24px">
        <Text flex={1} color={colors.gray[400]} size="sm">
          {batches.length > 0 &&
            `Queued on ${networkDisplayName(network)}. Each account signs its operations together, in this order.`}
        </Text>
        <CSVFileUploader />
        <Text maxWidth="360px" color={colors.gray[400]} size="sm">
          Each CSV row is recipient, amount for tez, or recipient, amount, token contract, optional
          token ID for a token, with amounts in whole units.
        </Text>
      </Flex>
      <Box overflowY="auto" minHeight="80%">
        {batches.length > 0 ? (
          batches.map(batch => <BatchView key={batch.sender.address.pkh} operations={batch} />)
        ) : (
          <NoItems
            description="In a send form, choose Insert Into Batch, or load a CSV file. What you queue here is signed in one go."
            size="lg"
            title="Your batch is empty"
          />
        )}
      </Box>
    </Flex>
  );
};
