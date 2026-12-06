import { Flex, Text, type TextProps } from "@maroni/components/ui";
import { type FA12TokenBalance, type FA2TokenBalance, tokenNameSafe } from "@maroni/core";
import { verifiedTokens } from "@maroni/tezos";

import { VerifiedIcon } from "../../assets/icons";

export const TokenNameWithIcon = ({
  token,
  ...textProps
}: { token: FA12TokenBalance | FA2TokenBalance } & TextProps) => {
  const isVerified = verifiedTokens.includes(token.contract);
  return (
    <Flex alignItems="center">
      <Text {...textProps} marginRight="4px">
        {tokenNameSafe(token)}
      </Text>
      {isVerified && <VerifiedIcon />}
    </Flex>
  );
};
