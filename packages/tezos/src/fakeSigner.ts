import { type Signer } from "@taquito/taquito";

/**
 * Is used to simulate operations without a risk
 * of accidentally signing them
 */
export class FakeSigner implements Signer {
  pk: string;
  pkh: string;
  proof: string | undefined;

  constructor(pk: string, pkh: string, proof?: string) {
    this.pk = pk;
    this.pkh = pkh;
    this.proof = proof;
  }

  publicKey() {
    return Promise.resolve(this.pk);
  }

  publicKeyHash() {
    return Promise.resolve(this.pkh);
  }

  sign() {
    return Promise.reject(new Error("`sign` method not available"));
  }

  secretKey() {
    return Promise.reject(new Error("empty secret key"));
  }

  provePossession() {
    if (!this.proof) {
      return Promise.reject(
        new Error("BLS proof of possession is required to reveal a tz4 account")
      );
    }
    return Promise.resolve({
      sig: this.proof,
      prefixSig: this.proof,
      rawSignature: new Uint8Array(),
    });
  }
}
