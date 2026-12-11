import { Box, Flex, Heading, Text } from "@maroni/components/ui";
import { useBatches } from "@maroni/state";

import { BatchView } from "./BatchView";
import { CSVFileUploader } from "../../components/CSVFileUploader";
import { NoItems } from "../../components/NoItems";
import { TopBar } from "../../components/TopBar";
import colors from "../../style/colors";

const FilterController = ({ batchPending }: { batchPending: number }) => (
  <Flex alignItems="center" marginTop="24px" marginBottom="24px">
    <Heading flex={1} color={colors.orangeL} size="sm">
      {batchPending} Pending
    </Heading>
    <CSVFileUploader />
    <Text maxWidth="360px" marginLeft="8px" color={colors.gray[400]} size="sm">
      Each CSV row is recipient, amount for tez, or recipient, amount, token contract, optional
      token ID for a token, with amounts in whole units.
    </Text>
  </Flex>
);

export const BatchPage = () => {
  const batches = useBatches();

  return (
    <Flex flexDirection="column" height="100%">
      <TopBar title="Batch" />
      <FilterController batchPending={batches.length} />
      <Box overflowY="auto" minHeight="80%">
        {batches.length > 0 ? (
          batches.map(operations => (
            <BatchView key={operations.sender.address.pkh} operations={operations} />
          ))
        ) : (
          <NoItems
            description="There are no batch transactions to show..."
            size="lg"
            title="No batches to show"
          />
        )}
      </Box>
    </Flex>
  );
};
