import { Flex, VStack } from "@maroni/components/ui";
import { useVirtualWindow, virtualListItemProps, virtualSlots } from "@maroni/components";
import { fullId } from "@maroni/core";
import { useBuyTezUrl, useCurrentAccount, useGetAccountAllTokens } from "@maroni/state";

import { Token } from "./Token";
import { AssetSearchButton } from "../../components/AssetSearch/AssetSearchButton";
import { EmptyMessage } from "../../components/EmptyMessage";
import { useIsAccountVerified } from "../../components/Onboarding/VerificationFlow";
import { VerifyMessage } from "../../components/Onboarding/VerificationFlow/VerifyMessage";
import { ViewOverlay } from "../../components/ViewOverlay/ViewOverlay";

/**
 * A token row costs about 21 elements, so past this many rows the list alone passes 2,000
 * elements. Longer lists render only the rows on screen; shorter ones render every row.
 */
export const TOKENS_WINDOW_THRESHOLD = 100;

// A row on a wide screen: 30px of padding above and below the 56px name and address block.
const ESTIMATED_TOKEN_ROW_HEIGHT = 117;

export const Tokens = () => {
  const isVerified = useIsAccountVerified();
  const currentAccount = useCurrentAccount()!;
  const availableTokens = useGetAccountAllTokens()(currentAccount.address.pkh);

  const buyTezUrl = useBuyTezUrl(currentAccount.address.pkh);

  const count = availableTokens.length;
  const {
    ref,
    isWindowed,
    window: tokenWindow,
  } = useVirtualWindow<HTMLElement>({
    count,
    enabled: count > TOKENS_WINDOW_THRESHOLD,
    estimatedRowHeight: ESTIMATED_TOKEN_ROW_HEIGHT,
  });

  return (
    <>
      <Flex zIndex={1} flexGrow={1} width="full">
        {count ? (
          <Flex flexDirection="column" width="full">
            <Flex justifyContent="flex-end" marginBottom="12px">
              <AssetSearchButton />
            </Flex>
            <VStack ref={ref} width="full" {...(isWindowed ? { role: "list" } : {})}>
              {virtualSlots(tokenWindow).map(slot => {
                if (slot.kind === "space") {
                  return (
                    <li
                      key={slot.key}
                      style={{ display: "block", height: slot.height }}
                      aria-hidden
                    />
                  );
                }
                const token = availableTokens[slot.index];
                return (
                  token && (
                    <Token
                      key={fullId(token)}
                      token={token}
                      {...(isWindowed
                        ? { itemProps: virtualListItemProps(slot.index, count) }
                        : {})}
                    />
                  )
                );
              })}
            </VStack>
          </Flex>
        ) : isVerified ? (
          <EmptyMessage
            cta="Buy tez now"
            ctaUrl={buyTezUrl}
            subtitle={"You need tez to take part in any activity.\n Buy some to get started."}
            title="Get started with tokens"
          />
        ) : (
          <VerifyMessage />
        )}
      </Flex>
      {!count && <ViewOverlay iconType="tokens" />}
    </>
  );
};
