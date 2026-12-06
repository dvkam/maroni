import { type Token, tokenName, tokenPrettyAmount, tokenSymbol } from "@maroni/core";

export const tokenTitle = (token: Token | undefined, amount: string) => {
  if (!token) {
    return `${amount} Unknown Token`;
  }
  const name = tokenName(token);
  const prettyAmount = tokenPrettyAmount(amount, token, { showSymbol: false });

  // don't show the symbol if the token name is present
  const symbol = name ? undefined : tokenSymbol(token);

  return [prettyAmount, symbol, name].filter(Boolean).join(" ");
};
