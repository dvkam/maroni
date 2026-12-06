import { Image, type ImageProps } from "@maroni/components/ui";
import { type RawPkh } from "@maroni/tezos";

export const TokenIcon = ({ contract, ...props }: { contract: RawPkh } & ImageProps) => {
  const url = `https://services.tzkt.io/v1/avatars/${contract}`;
  return <Image fallbackSrc="./static/media/coin-front.svg" src={url} {...props} />;
};
