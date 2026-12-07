import { type Curves } from "@taquito/signer";

export type AccountCurve = Curves | "bls" | "mldsa44";

export type NetworkName = string; // must be unique

export type TezosL1Network = {
  kind?: "tezos-l1";
  name: NetworkName;
  rpcUrl: string;
  tzktApiUrl: string;
  tzktExplorerUrl?: string | undefined;
  buyTezUrl?: string | undefined;
};

export type EtherlinkMichelsonNetwork = {
  kind: "etherlink-michelson";
  name: NetworkName;
  label: string;
  rpcUrl: string;
  chainId: string;
  evmRpcUrl: string;
  evmChainId: string;
  tzktApiUrl?: undefined;
  tzktExplorerUrl?: undefined;
  buyTezUrl?: undefined;
};

export type Network = TezosL1Network | EtherlinkMichelsonNetwork;

export type RawPkh = string;

export type BigmapId = number;

export type PublicKeyPair = {
  pk: string;
  pkh: string;
};

export type ContractAddress = {
  type: "contract";
  pkh: RawPkh;
};

export type ImplicitAddress = {
  type: "implicit";
  pkh: RawPkh;
};

export type SmartRollupAddress = {
  type: "smart_rollup";
  pkh: RawPkh;
};

export type Address = ContractAddress | ImplicitAddress | SmartRollupAddress;

export type Estimation = {
  storageLimit: number;
  gasLimit: number;
  fee: number;
};
export type ExecuteParams = Estimation;

export type SignerConfig = { network: Network } & (
  | { type: "ledger"; account: { derivationPath: string; curve: Curves } }
  | { type: "mnemonic"; secretKey: string }
  | { type: "secret_key"; secretKey: string }
  | { type: "social"; secretKey: string }
  | {
      type: "fake";
      signer: { pk: string; address: ImplicitAddress; proof?: string | undefined };
    }
);
