import { PrefixV2 } from "@taquito/utils";
import { encrypt } from "@maroni/crypto";
import {
  type AccountCurve,
  getProofOfPossessionFromSk,
  getPublicKeyPairFromSk,
  parseImplicitPkh,
} from "@maroni/tezos";
import { CustomError } from "@maroni/utils";

import { accountsActions } from "../slices/accounts";
import { type AppDispatch } from "../store";

const ENCRYPTED_SECRET_KEY_PREFIXES = [
  PrefixV2.Ed25519EncryptedSeed,
  PrefixV2.Secp256k1EncryptedSecretKey,
  PrefixV2.P256EncryptedSecretKey,
  PrefixV2.BLS12_381EncryptedSecretKey,
  PrefixV2.MLDSA44EncryptedSecretKey,
] as const;

export const getCurve = (secretKey: string): AccountCurve => {
  // Support both old and new prefix formats for backward compatibility
  if (
    secretKey.startsWith(PrefixV2.Ed25519EncryptedSeed) ||
    secretKey.startsWith(PrefixV2.Ed25519Seed)
  ) {
    return "ed25519";
  }
  if (
    secretKey.startsWith(PrefixV2.Secp256k1EncryptedSecretKey) ||
    secretKey.startsWith(PrefixV2.Secp256k1SecretKey)
  ) {
    return "secp256k1";
  }
  if (
    secretKey.startsWith(PrefixV2.P256EncryptedSecretKey) ||
    secretKey.startsWith(PrefixV2.P256SecretKey)
  ) {
    return "p256";
  }
  if (
    secretKey.startsWith(PrefixV2.BLS12_381EncryptedSecretKey) ||
    secretKey.startsWith(PrefixV2.BLS12_381SecretKey)
  ) {
    return "bls";
  }
  if (
    secretKey.startsWith(PrefixV2.MLDSA44EncryptedSecretKey) ||
    secretKey.startsWith(PrefixV2.MLDSA44SecretKey)
  ) {
    return "mldsa44";
  }
  throw new CustomError("Invalid secret key");
};

export const isEncryptedSecretKeyPrefix = (secretKeyPrefix: string) =>
  ENCRYPTED_SECRET_KEY_PREFIXES.some(prefix => secretKeyPrefix.startsWith(prefix));

export const makeSecretKeyAccount = async ({
  secretKey,
  label,
  password,
}: {
  secretKey: string;
  label: string;
  password: string;
}) => {
  const { pk, pkh } = await getPublicKeyPairFromSk(secretKey);
  const proof = await getProofOfPossessionFromSk(secretKey);
  const encryptedSecretKey = await encrypt(secretKey, password);
  const account = {
    type: "secret_key" as const,
    pk,
    label,
    curve: getCurve(secretKey),
    address: parseImplicitPkh(pkh),
    ...(proof ? { proof } : {}),
  };

  return {
    account,
    encryptedSecretKey,
  };
};

export const restoreFromSecretKey =
  ({ secretKey, label, password }: { secretKey: string; label: string; password: string }) =>
  async (dispatch: AppDispatch) => {
    const { account, encryptedSecretKey } = await makeSecretKeyAccount({
      secretKey,
      label,
      password,
    });
    dispatch(accountsActions.addAccount(account));
    dispatch(accountsActions.setDefaultAccount());
    dispatch(accountsActions.addSecretKey({ pkh: account.address.pkh, encryptedSecretKey }));
  };
