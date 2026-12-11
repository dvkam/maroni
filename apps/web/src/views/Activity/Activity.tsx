import { Box, Center, Divider, Flex, Image, Spinner } from "@maroni/components/ui";
import { type Account } from "@maroni/core";
import { useGetOperations } from "@maroni/data-polling";
import { useBuyTezUrl, useCurrentAccount } from "@maroni/state";

import loadingDots from "../../assets/loading-dots.gif";
import { EmptyMessage } from "../../components/EmptyMessage";
import { ExportActivityButton } from "../../components/ExportActivity/ExportActivityButton";
import { VerifyMessage, useIsAccountVerified } from "../../components/Onboarding/VerificationFlow";
import { OperationTile } from "../../components/OperationTile";
import { ViewOverlay } from "../../components/ViewOverlay/ViewOverlay";
import { useColor } from "../../styles/useColor";

export const Activity = () => {
  const isVerified = useIsAccountVerified();

  const color = useColor();
  const currentAccount = useCurrentAccount();

  const { operations, isLoading, isFirstLoad, triggerRef } = useGetOperations(
    [currentAccount ?? ({} as Account)],
    isVerified
  );

  const buyTezUrl = useBuyTezUrl(currentAccount?.address.pkh);

  const isEmpty = operations.length === 0 && !isLoading;

  return (
    <>
      <Flex zIndex={1} flexDirection="column" flexGrow={1}>
        {isLoading && isFirstLoad && (
          <Center display="flex" height="100%" minHeight="136px">
            <Spinner />
          </Center>
        )}

        {isVerified ? (
          isEmpty && (
            <EmptyMessage
              margin="auto"
              cta="Buy tez now"
              ctaUrl={buyTezUrl}
              subtitle={"You need tez to take part in any activity.\n Buy some to get started."}
              title="Welcome to your Web3 wallet"
            />
          )
        ) : (
          <VerifyMessage />
        )}
        {isVerified && operations.length > 0 && currentAccount && (
          <Flex justifyContent="flex-end" marginBottom="12px">
            <ExportActivityButton accounts={[currentAccount]} />
          </Flex>
        )}
        {isVerified && operations.length > 0 && (
          <Box borderRadius="8px">
            {operations.map((operation, i) => {
              const isFirst = i === 0;
              const isLast = i === operations.length - 1;

              return (
                <OperationTile
                  key={operation.id}
                  paddingTop={isFirst ? 0 : "24px"}
                  paddingBottom={isLast ? 0 : "24px"}
                  borderBottom={isLast ? "none" : "1px solid"}
                  borderBottomColor={color("100")}
                  operation={operation}
                />
              );
            })}
            {/* trigger for loading more operations */}
            <Box ref={triggerRef} />
            <Center flexDirection="column" display={isLoading && !isFirstLoad ? "flex" : "none"}>
              <Divider />
              <Image width="100px" height="50px" src={loadingDots} />
            </Center>
          </Box>
        )}
      </Flex>
      {isEmpty && <ViewOverlay iconType="activity" />}
    </>
  );
};
