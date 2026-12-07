import { type Signer } from "@taquito/taquito";

/**
 * Is used to simulate operations without a risk
 * of accidentally signing them
 */
export class FakeSigner implements Signer {
  pk: string;
  pkh: string;

  constructor(pk: string, pkh: string) {
    this.pk = pk;
    this.pkh = pkh;
  }

  async publicKey() {
    return Promise.resolve(this.pk);
  }

  async publicKeyHash() {
    return Promise.resolve(this.pkh);
  }

  async sign() {
    return Promise.reject(new Error("`sign` method not available"));
  }

  async secretKey() {
    return Promise.reject(new Error("empty secret key"));
  }
}
