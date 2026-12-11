import { Center, Heading } from "@maroni/components/ui";
import { type NFTBalance } from "@maroni/core";

import { useColor } from "../../styles/useColor";

// Spans, so the pill can sit inside a button.
export const NFTBalancePill = ({ nft }: { nft: NFTBalance }) => {
  const color = useColor();
  if (Number(nft.balance) < 2) {
    return null;
  }

  return (
    <Center
      as="span"
      position="absolute"
      bottom="12px"
      left="12px"
      padding="4px 12px"
      color={color("900")}
      background={color("300")}
      borderRadius="full"
      data-testid="nft-balance"
    >
      <Heading as="span" size="sm">
        {nft.balance}
      </Heading>
    </Center>
  );
};
