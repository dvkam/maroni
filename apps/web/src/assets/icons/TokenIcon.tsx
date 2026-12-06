import { Image, type ImageProps } from "@maroni/components/ui";
import { type RawPkh } from "@maroni/tezos";

type TokenIconProps = {
  contract: RawPkh;
} & ImageProps;

export const TokenIcon = ({ contract, ...props }: TokenIconProps) => {
  const url = `https://services.tzkt.io/v1/avatars/${contract}`;

  return <Image fallbackSrc="./static/coin-front.svg" src={url} {...props} />;
};
