import crypto from "crypto";

import TransportWebUSB from "@ledgerhq/hw-transport-webusb";
import { DerivationType, LedgerSigner } from "@taquito/ledger-signer";
import { Parser } from "@taquito/michel-codec";
import { type Curves, InMemorySigner } from "@taquito/signer";
import { TezosToolkit } from "@taquito/taquito";
import { PrefixV2 } from "@taquito/utils";
import { CustomError } from "@maroni/utils";

import { DefaultNetworks, EtherlinkMichelsonNetworks, isEtherlinkMichelson } from "./Network";
import { FakeSigner } from "./fakeSigner";
import { type AccountCurve, type PublicKeyPair, type SignerConfig } from "./types";

export const generateHash = (): string => {
  const utf8 = new TextEncoder().encode(Date.now().toString());
  const hash = crypto.createHash("sha256").update(utf8).digest("hex");

  return hash.slice(0, 8);
};

export const curveToDerivationType = (curve: AccountCurve): DerivationType => {
  switch (curve) {
    case "ed25519":
      return DerivationType.ED25519;
    case "secp256k1":
      return DerivationType.SECP256K1;
    case "p256":
      return DerivationType.P256;
    case "bip25519":
      throw new CustomError("bip25519 is not supported in Tezos");
    case "bls":
      throw new CustomError("bls (tz4) is not supported on Ledger");
    case "mldsa44":
      throw new CustomError("mldsa44 (tz5) is not supported on Ledger");
    default:
      throw new CustomError("Unsupported curve");
  }
};

export const makeSigner = async (config: SignerConfig) => {
  switch (config.type) {
    case "social":
    case "mnemonic":
    case "secret_key":
      return new InMemorySigner(config.secretKey);
    case "ledger": {
      // Close existing connections to be able to re-initiate
      const devices: unknown[] = await TransportWebUSB.list();
      for (const device of devices) {
        if (
          typeof device === "object" &&
          device !== null &&
          "close" in device &&
          typeof device.close === "function"
        ) {
          const closed: unknown = Reflect.apply(device.close, device, []);
          await Promise.resolve(closed);
        }
      }
      const transport = await TransportWebUSB.create();
      const signer = new LedgerSigner(
        transport,
        config.account.derivationPath,
        false, // PK Verification not needed
        curveToDerivationType(config.account.curve)
      );

      return signer;
    }
    case "fake":
      return new FakeSigner(config.signer.pk, config.signer.address.pkh, config.signer.proof);
    default:
      throw new CustomError("Unsupported signer config");
  }
};

export const makeToolkit = async (config: SignerConfig) => {
  const rpcUrl = new URL(config.network.rpcUrl);
  if (
    isEtherlinkMichelson(config.network) ||
    EtherlinkMichelsonNetworks.some(network => new URL(network.rpcUrl).hostname === rpcUrl.hostname)
  ) {
    throw new CustomError("Maroni supports viewing only on Etherlink Michelson.");
  }
  const toolkit = new TezosToolkit(config.network.rpcUrl);
  if (!DefaultNetworks.some(network => new URL(network.rpcUrl).href === rpcUrl.href)) {
    const chainId = await toolkit.rpc.getChainId();
    if (EtherlinkMichelsonNetworks.some(network => network.chainId === chainId)) {
      throw new CustomError("Maroni supports viewing only on Etherlink Michelson.");
    }
  }
  const signer = await makeSigner(config);
  toolkit.setSignerProvider(signer);

  return toolkit;
};

export const getPublicKeyPairFromSk = async (sk: string): Promise<PublicKeyPair> => {
  const signer = new InMemorySigner(sk);

  return { pk: await signer.publicKey(), pkh: await signer.publicKeyHash() };
};

export const getProofOfPossessionFromSk = async (sk: string): Promise<string | undefined> => {
  if (!sk.startsWith(PrefixV2.BLS12_381SecretKey)) {
    return undefined;
  }
  const signer = new InMemorySigner(sk);
  const { prefixSig } = await signer.provePossession();
  return prefixSig;
};

export const derivePublicKeyPair = async (
  mnemonic: string,
  derivationPath: string,
  curve: Curves
): Promise<PublicKeyPair> =>
  deriveSecretKey(mnemonic, derivationPath, curve).then(getPublicKeyPairFromSk);

export const deriveSecretKey = async (mnemonic: string, derivationPath: string, curve: Curves) =>
  InMemorySigner.fromMnemonic({
    mnemonic,
    derivationPath,
    curve,
  }).secretKey();

export const isValidMichelson = (object: unknown): boolean => {
  if (typeof object !== "object" || object === null) {
    return false;
  }
  try {
    new Parser().parseJSON(object);

    return true;
  } catch {
    return false;
  }
};

export const getLedgerPublicKeyPair = async (
  derivationPath: string,
  curve: Curves
): Promise<PublicKeyPair> => {
  const transport = await TransportWebUSB.create();
  const ledgerSigner = new LedgerSigner(
    transport,
    derivationPath,
    true,
    curveToDerivationType(curve)
  );
  const pk = await ledgerSigner.publicKey();
  const pkh = await ledgerSigner.publicKeyHash();
  await transport.close();

  return { pk, pkh };
};

export const getIPFSurl = (ipfsPath?: string) =>
  ipfsPath?.replace("ipfs://", "https://ipfs.io/ipfs/");

// todo: test
export const decryptSecretKey = async (secretKey: string, password: string) => {
  try {
    const signer = await InMemorySigner.fromSecretKey(secretKey.trim(), password);

    return await signer.secretKey();
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "";

    // if the password doesn't match taquito throws this error
    if (message.includes("can't decrypt secret key")) {
      throw new CustomError("Key-password pair is invalid");
    }

    if (message.includes("Invalid private key")) {
      throw new CustomError("Invalid secret key: checksum doesn't match");
    }

    throw new CustomError(message);
  }
};
