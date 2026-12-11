import type { DerivationType } from "@taquito/ledger-signer";
import { type Curves } from "@taquito/signer";
import { PrefixV2 } from "@taquito/utils";
import { CustomError } from "@maroni/utils";

import { DefaultNetworks, EtherlinkMichelsonNetworks, isEtherlinkMichelson } from "./Network";
import { FakeSigner } from "./fakeSigner";
import { type AccountCurve, type PublicKeyPair, type SignerConfig } from "./types";

export const generateHash = (): string => {
  const bytes = new Uint8Array(4);
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.getRandomValues === "function"
  ) {
    globalThis.crypto.getRandomValues(bytes);
    return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
  }
  return Date.now().toString(16).slice(-8).padStart(8, "0");
};

export const curveToDerivationType = (
  curve: AccountCurve,
  derivationTypes: typeof DerivationType
): DerivationType => {
  switch (curve) {
    case "ed25519":
      return derivationTypes.ED25519;
    case "secp256k1":
      return derivationTypes.SECP256K1;
    case "p256":
      return derivationTypes.P256;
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
    case "secret_key": {
      const { InMemorySigner } = await import("@taquito/signer");
      return new InMemorySigner(config.secretKey);
    }
    case "ledger": {
      const [{ default: TransportWebUSB }, { DerivationType, LedgerSigner }] = await Promise.all([
        import("@ledgerhq/hw-transport-webusb"),
        import("@taquito/ledger-signer"),
      ]);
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
        curveToDerivationType(config.account.curve, DerivationType)
      );

      return signer;
    }
    case "fake":
      return new FakeSigner(config.signer.pk, config.signer.address.pkh, config.signer.proof);
    default:
      throw new CustomError("Unsupported signer config");
  }
};

// What the user is told when the key that would sign is not the account's. Each says that
// nothing was signed, because the check runs before anything is.
const signerMismatchMessage = (type: Exclude<SignerConfig["type"], "fake">): string => {
  switch (type) {
    case "ledger":
      return "This Ledger doesn't hold the key for this account. Nothing was signed. Connect the Ledger you added the account from. If you used a passphrase on it, unlock it with the same one.";
    case "social":
      return "You're signed in with an account that doesn't own this wallet account. Nothing was signed. Sign in with the account you used when you added it.";
    default:
      return "The saved key for this account doesn't match its address. Nothing was signed. Remove the account and import it again from its seed phrase or secret key.";
  }
};

/**
 * Thrown by `makeToolkit` when the key that would sign is not the account's. Its message already
 * tells the user what to do, so callers show it as it is, without generic advice of their own.
 */
export class SignerMismatchError extends CustomError {
  constructor(type: Exclude<SignerConfig["type"], "fake">) {
    super(signerMismatchMessage(type));
    this.name = "SignerMismatchError";
  }
}

/**
 * Makes the toolkit that signs for `config.account`.
 *
 * It throws unless the key it was given (or the connected Ledger) is the key of that account.
 * An operation has no sender of its own: it is sent from whatever key signs it. A wrong key,
 * a Ledger with another passphrase or a damaged stored secret would otherwise sign for a
 * different address without anyone noticing.
 */
export const makeToolkit = async (config: SignerConfig) => {
  const rpcUrl = new URL(config.network.rpcUrl);
  if (
    isEtherlinkMichelson(config.network) ||
    EtherlinkMichelsonNetworks.some(network => new URL(network.rpcUrl).hostname === rpcUrl.hostname)
  ) {
    throw new CustomError("Maroni supports viewing only on Etherlink Michelson.");
  }
  // Before any request to the network, so a wrong key is refused offline too.
  const signer = await makeSigner(config);
  if (config.type !== "fake" && (await signer.publicKeyHash()) !== config.account.address.pkh) {
    throw new SignerMismatchError(config.type);
  }
  const { TezosToolkit } = await import("@taquito/taquito");
  const toolkit = new TezosToolkit(config.network.rpcUrl);
  if (!DefaultNetworks.some(network => new URL(network.rpcUrl).href === rpcUrl.href)) {
    const chainId = await toolkit.rpc.getChainId();
    if (EtherlinkMichelsonNetworks.some(network => network.chainId === chainId)) {
      throw new CustomError("Maroni supports viewing only on Etherlink Michelson.");
    }
  }
  toolkit.setSignerProvider(signer);

  return toolkit;
};

export const getPublicKeyPairFromSk = async (sk: string): Promise<PublicKeyPair> => {
  const { InMemorySigner } = await import("@taquito/signer");
  const signer = new InMemorySigner(sk);

  return { pk: await signer.publicKey(), pkh: await signer.publicKeyHash() };
};

export const getProofOfPossessionFromSk = async (sk: string): Promise<string | undefined> => {
  if (!sk.startsWith(PrefixV2.BLS12_381SecretKey)) {
    return undefined;
  }
  const { InMemorySigner } = await import("@taquito/signer");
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

export const deriveSecretKey = async (mnemonic: string, derivationPath: string, curve: Curves) => {
  const { InMemorySigner } = await import("@taquito/signer");
  return InMemorySigner.fromMnemonic({
    mnemonic,
    derivationPath,
    curve,
  }).secretKey();
};

export const getLedgerPublicKeyPair = async (
  derivationPath: string,
  curve: Curves
): Promise<PublicKeyPair> => {
  const [{ default: TransportWebUSB }, { DerivationType, LedgerSigner }] = await Promise.all([
    import("@ledgerhq/hw-transport-webusb"),
    import("@taquito/ledger-signer"),
  ]);
  const transport = await TransportWebUSB.create();
  const ledgerSigner = new LedgerSigner(
    transport,
    derivationPath,
    true,
    curveToDerivationType(curve, DerivationType)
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
    const { InMemorySigner } = await import("@taquito/signer");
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
