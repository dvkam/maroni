import { type RawPkh } from "@maroni/tezos";

export type Delegate = {
  address: RawPkh;
  name: string;
  stakingBalance: number;
};
