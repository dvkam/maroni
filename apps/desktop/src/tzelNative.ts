export type TzelNativePaymentAddress = {
  d_j: string;
  auth_root: string;
  auth_pub_seed: string;
  nk_tag: string;
  ek_d: string;
  ek_v: string;
};

export type TzelNativeAddress = {
  index: number;
  address: TzelNativePaymentAddress;
};

export type TzelNativeStatus = {
  state: "unavailable" | "uninitialized" | "view-only" | "ready";
  addresses?: (TzelNativeAddress & { balance: string; available: string; notes: number })[];
  message?: string;
  submission?: TzelNativeSubmission;
  submissionAvailable?: boolean;
};

export type TzelNativeSubmission = {
  state: "pending" | "submitted" | "unknown" | "failed";
  submissionId?: string;
  operationHash?: string;
};

export type TzelNativeDeposit = {
  bridgeContract: string;
  entrypoint: "mint";
  params: { prim: "Pair"; args: [{ bytes: string }, { string: string }] };
  poolHash: string;
  amountMutez: string;
};

export type TzelNativeBridge = {
  status(): Promise<TzelNativeStatus>;
  initialize(): Promise<TzelNativeStatus>;
  receive(): Promise<TzelNativeAddress>;
  sync(): Promise<TzelNativeStatus>;
  prepareDeposit(input: { amountMutez: string }): Promise<TzelNativeDeposit>;
  shield(input: { poolHash: string; amountMutez?: string }): Promise<TzelNativeSubmission>;
  send(input: {
    recipient: TzelNativePaymentAddress;
    amountMutez: string;
  }): Promise<TzelNativeSubmission>;
  unshield(input: { recipient: string; amountMutez: string }): Promise<TzelNativeSubmission>;
  submissionStatus(input: { submissionId: string }): Promise<TzelNativeSubmission>;
  exportViewStatus(): Promise<string>;
  exportViewMaterial(): Promise<void>;
  clearLocalWallet(): Promise<boolean>;
};
