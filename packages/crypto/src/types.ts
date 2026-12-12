type Hex = string;

export type EncryptedData = {
  iv: Hex;
  salt: Hex;
  data: Hex;
};

/** Encrypted data and the key derivation iterations its key was derived in. */
export type IteratedEncryptedData = EncryptedData & {
  iterations: number;
};

export type UmamiV1Backup = {
  version: string;
  derivationPaths: string[];
  recoveryPhrases: EncryptedData[];
};
