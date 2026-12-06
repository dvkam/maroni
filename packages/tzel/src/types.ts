export type TzelOperationKind = "shield" | "transfer" | "unshield";

export type TzelCryptoMode = "wasm" | "simulated-shadownet";

export type TzelDiversifiedAddress = {
  address: string;
  diversificationIndex: number;
  viewingTag: string;
};

export type TzelNote = {
  commitment: string;
  nullifier: string;
  amountMutez: bigint;
  diversificationIndex: number;
  spent: boolean;
  createdAt: number;
};

export type TzelEncryptedMemo = {
  commitment: string;
  ciphertextHex: string;
  viewingTag: string;
  amountMutezHint?: string;
  diversificationIndex?: number;
};

export type TzelSpendAuthorizationPayload = {
  kind: TzelOperationKind;
  network: string;
  recipient: string;
  amountMutez: bigint;
  protocolFeeMutez: bigint;
  dalFeeMutez: bigint;
  inputCommitments: readonly string[];
  nonce: string;
};

export type TzelWotsSignature = {
  leafIndex: number;
  address: string;
  payloadHashHex: string;
  signatureHex: string;
  mode: TzelCryptoMode;
};

export type TzelProverStage =
  | "idle"
  | "authorizing_wots"
  | "submitting_job"
  | "proving_stark"
  | "posting_dal"
  | "confirmed"
  | "failed"
  | "cancelled";

export type TzelProverProgress = {
  stage: TzelProverStage;
  percent: number;
  message: string;
  kind?: TzelOperationKind;
  jobId?: string;
  operationHash?: string;
  error?: string;
};

export type TzelWotsState = {
  address: string;
  nextIndex: number;
  maxKeys: number;
  consumedRatio: number;
  rotationRecommended: boolean;
  requiresRollupScan: boolean;
  pendingWalIndex: number | null;
  lastUpdatedAt: number;
};

export type TzelOperationReceipt = {
  kind: TzelOperationKind;
  operationHash: string;
  jobId: string;
  amountMutez: bigint;
  protocolFeeMutez: bigint;
  dalFeeMutez: bigint;
  recipient: string;
  wotsLeafIndex: number | null;
  timestamp: number;
};

export type TzelVaultSnapshot = {
  initialized: boolean;
  network: string;
  cryptoMode: TzelCryptoMode;
  proverUrl: string;
  detectionServiceUrl: string;
  activeAddress: TzelDiversifiedAddress | null;
  diversifiedAddresses: readonly TzelDiversifiedAddress[];
  balanceMutez: bigint;
  unspentNoteCount: number;
  wotsState: TzelWotsState | null;
  proverProgress: TzelProverProgress;
  recentOperations: readonly TzelOperationReceipt[];
};
