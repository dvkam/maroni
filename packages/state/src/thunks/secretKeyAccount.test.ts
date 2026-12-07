import { PrefixV2, b58Encode } from "@taquito/utils";
import { mockMnemonicAccount } from "@maroni/core";
import { type EncryptedData, decrypt } from "@maroni/crypto";

import { getCurve, isEncryptedSecretKeyPrefix, restoreFromSecretKey } from "./secretKeyAccount";
import { type UmamiStore, makeStore } from "../store";
import { addTestAccount } from "../testUtils";

const BLS_SECRET_KEY = "BLsk1WMUygAiAwd5FSm5AuBdLzDd3b52JTd5jAVUZN6kzkrYCcjCdW";
const BLS_PUBLIC_KEY =
  "BLpk1vkTb4dBfMXByb54fM3WQiCfhDFHnmox1JigiqfugSGRJNpdwBrNugwek5wZKQtfC8j9hFGK";
const BLS_PKH = "tz4UrZWfN5KBZizAG3xCbgerWUxryeJXFL6X";
const MLDSA_SECRET_KEY = b58Encode(new Uint8Array(3872).fill(2), PrefixV2.MLDSA44SecretKey);

let store: UmamiStore;

beforeEach(() => {
  store = makeStore();
});

describe("secretKeyAccount", () => {
  describe.each([
    {
      curve: "ed25519" as const,
      secretKey: "edsk3QoqBuvdamxouPhin7swCvkQNgq4jP5KZPbwWNnwdZpSpJiEbq",
      publicKey: "edpkvGfYw3LyB1UcCahKQk4rF2tvbMUk8GFiTuMjL75uGXrpvKXhjn",
      pkh: "tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb",
    },
    {
      curve: "secp256k1" as const,
      secretKey: "spsk2jm29sHC99HDi64VBpSwEMZRQ7WfHdvQPVMZCkyWyR4spBrtRW",
      publicKey: "sppk7cFUHS8Awn5EMtC2ymhbuAXfY26397kErEmnjGcbD7mZZm1Cae7",
      pkh: "tz2XP1sHKe9YjpfQTt7oWcMgyxN8RkMURnHE",
    },
    {
      curve: "p256" as const,
      secretKey: "p2sk475pFLkLHURkbxYJN8tmJ52XDd27Cc5Rhj5Ujy9sEnLVEYH3zZ",
      publicKey: "p2pk66yNek9wyZaZeVZGcJsW3USvBj5c8n3exxD4kFPLV3PbCBEB29a",
      pkh: "tz3VqWhp2bQczQEYyfYnzj4XBRPqbreuqb3W",
    },
  ])("restore $curve key", ({ secretKey, curve, publicKey, pkh }) => {
    it("adds account and secret key to accounts slice", async () => {
      const label = "Test Account";
      const password = "12345678";

      await store.dispatch(
        restoreFromSecretKey({
          secretKey,
          label,
          password,
        })
      );

      expect(store.getState().accounts.items).toEqual([
        {
          type: "secret_key",
          address: { pkh, type: "implicit" },
          label: "Test Account",
          curve,
          pk: publicKey,
        },
      ]);

      const encrypted = store.getState().accounts.secretKeys[pkh] as EncryptedData;
      const decrypted = await decrypt(encrypted, password);
      expect(decrypted).toEqual(secretKey);
    });

    it("doesn't update accounts slice on adding account with existing pkh", async () => {
      const existingMnemonic = mockMnemonicAccount(0, {
        curve,
        pk: publicKey,
        address: { type: "implicit" as const, pkh },
      });

      addTestAccount(store, existingMnemonic);

      const label = "Secret Key Acc";
      const password = "12345678";

      await expect(() =>
        store.dispatch(
          restoreFromSecretKey({
            secretKey,
            label,
            password,
          })
        )
      ).rejects.toThrow(`Can't add account with address ${pkh} because it already exists.`);

      expect(store.getState().accounts.items).toEqual([existingMnemonic]);
      expect(store.getState().accounts.secretKeys).toEqual({});
    });
  });

  describe("getCurve", () => {
    it("returns ed25519 for edsk", () => {
      expect(
        getCurve(
          "edskRk1hRPhBCsGRDfqRBKDY5ecPKLfBhQDC4MvmWwa8i8dXUiGEyWJ7vUDjFo1k59PHfRrQKSEM9ieJNH3FbqrrDFg18ZZorh"
        )
      ).toEqual("ed25519");
      expect(
        getCurve(
          "edesk1GXwWmGjXiLHBKxGBxwmNvG21vKBh6FBxc4CyJ8adQQE2avP5vBB57ZUZ93Anm7i4k8RmsHaPzVAvpnHkFF"
        )
      ).toEqual("ed25519");
    });

    it("returns secp256k1 for spsk", () => {
      expect(getCurve("spsk24EJohZHJkZnWEzj3w9wE7BFARpFmq5WAo9oTtqjdJ2t4pyoB3")).toEqual(
        "secp256k1"
      );
      expect(
        getCurve(
          "spesk1ZJjoYUkfR2HDYgFEDRyhSkCCdPjv5P33sV1mxmPCqXZ7kTCsSuUPkgEGBBLuMGP4YoLHqBqnLj775vREpi"
        )
      ).toEqual("secp256k1");
    });

    it("returns p256 for p2sk", () => {
      expect(getCurve("p2sk2QJEAksohs8eCZJNGiptfSDuSC9LofkLPfABLfJFJyNTLDWXfs")).toEqual("p256");
      expect(
        getCurve(
          "p2esk2TFqgNcoT4u99ut5doGTUFNwo9x4nNvkpM6YMLqXrt4SbFdQnqLM3hoAXLMB2uZYazj6LZGvcoYzk16H6Et"
        )
      ).toEqual("p256");
    });

    it("returns bls for BLsk and BLesk", () => {
      expect(getCurve(BLS_SECRET_KEY)).toEqual("bls");
      expect(getCurve("BLesk1test")).toEqual("bls");
    });

    it("returns mldsa44 for mdsk and mdesk", () => {
      expect(getCurve(MLDSA_SECRET_KEY)).toEqual("mldsa44");
      expect(getCurve("mdesk1test")).toEqual("mldsa44");
    });

    it("throws if secret key is invalid", () => {
      expect(() => getCurve("invalid")).toThrow("Invalid secret key");
    });
  });

  describe("isEncryptedSecretKeyPrefix", () => {
    it.each([
      ["edesk1test", true],
      ["spesk1test", true],
      ["p2esk1test", true],
      ["BLesk1test", true],
      ["mdesk1test", true],
      ["edsk1test", false],
      ["spsk1test", false],
      ["p2sk1test", false],
      ["BLsk1test", false],
      ["mdsk1test", false],
      ["xxeInvalid", false],
    ])("returns %s for %s", (prefix, expected) => {
      expect(isEncryptedSecretKeyPrefix(prefix)).toBe(expected);
    });
  });

  it("restores tz4 (BLS) secret key with Proof of Possession", async () => {
    await store.dispatch(
      restoreFromSecretKey({
        secretKey: BLS_SECRET_KEY,
        label: "BLS Account",
        password: "12345678",
      })
    );

    const [account] = store.getState().accounts.items;
    expect(account).toMatchObject({
      type: "secret_key",
      address: { pkh: BLS_PKH, type: "implicit" },
      label: "BLS Account",
      curve: "bls",
      pk: BLS_PUBLIC_KEY,
    });
    expect(account?.type === "secret_key" ? account.proof : undefined).toMatch(/^BLsig/);
  });

  it("restores tz5 (ML-DSA-44) secret key", async () => {
    await store.dispatch(
      restoreFromSecretKey({
        secretKey: MLDSA_SECRET_KEY,
        label: "PQ Account",
        password: "12345678",
      })
    );

    const [account] = store.getState().accounts.items;
    expect(account).toMatchObject({
      type: "secret_key",
      label: "PQ Account",
      curve: "mldsa44",
    });
    expect(account?.address.pkh).toMatch(/^tz5/);
    expect(account?.pk).toMatch(/^mdpk/);
  });
});
