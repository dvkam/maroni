import { Image, type ImageProps } from "@umami/components/ui";
import { type RawPkh } from "@umami/tezos";

type TokenIconProps = {
  contract: RawPkh;
} & ImageProps;

export const TokenIcon = ({ contract, ...props }: TokenIconProps) => {
  const url = `https://services.tzkt.io/v1/avatars/${contract}`;

  return <Image fallbackSrc="./static/coin-front.svg" src={url} {...props} />;
};
