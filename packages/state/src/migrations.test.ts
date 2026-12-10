import {
  mockLedgerAccount,
  mockMnemonicAccount,
  mockSecretKeyAccount,
  mockSocialAccount,
} from "@maroni/core";
import { SHADOWNET, mockImplicitAddress } from "@maroni/tezos";

import { accountsMigrations, mainStoreMigrations } from "./migrations";

type Migration11State = {
  networks: {
    current: { name: string; rpcUrl?: string };
    available: { name: string; rpcUrl?: string }[];
  };
  assets?: {
    accountStates?: Record<string, unknown>;
  };
  protocolSettings?: Record<
    string,
    {
      maxSlashingPeriod?: number;
      unstakeFinalizationDelay?: number;
      consensusRightsDelay?: number;
    }
  >;
};

const isMigration11Result = (value: unknown): value is Migration11State =>
  typeof value === "object" && value !== null && "networks" in value;

const runMigration11 = (state: Migration11State): Migration11State => {
  const result = mainStoreMigrations[11]!(state);
  if (!isMigration11Result(result)) {
    throw new Error("Expected synchronous Migration11State result");
  }
  return result;
};

const runAccountsMigration13 = (state: Record<string, unknown>): unknown =>
  accountsMigrations[13]!(state);

const migrate = (items: unknown[]) => runAccountsMigration13({ items });

describe("migrations", () => {
  describe("main migrations", () => {
    test("0", () => {
      expect(mainStoreMigrations[0]!({ multisigs: {} })).toEqual({ multisigs: { labelsMap: {} } });
    });

    test("1", () => {
      expect(mainStoreMigrations[1]!({})).toEqual({
        announcement: {
          html: "",
          seen: true,
        },
      });
    });

    test("5", () => {
      expect(
        mainStoreMigrations[5]!({
          assets: { transfers: { tez: "something" } },
        })
      ).toEqual({ assets: { transfers: {} } });
    });

    test("7", () => {
      const initialState = {
        assets: {
          blockLevel: 5,
          balances: {
            mutez: {
              [mockImplicitAddress(0).pkh]: 0,
              [mockImplicitAddress(1).pkh]: 1,
            },
            tokens: {
              [mockImplicitAddress(0).pkh]: [],
            },
          },
          delegationLevels: {
            [mockImplicitAddress(1).pkh]: 1,
          },
        },
      };
      expect(mainStoreMigrations[7]!(initialState)).toEqual({
        assets: { accountStates: {}, block: { level: 5 } },
      });
    });

    describe("9", () => {
      const migration = mainStoreMigrations[9]!;

      it("should update rpcUrl for mainnet", () => {
        const initialState = {
          networks: {
            current: { name: "mainnet", rpcUrl: "" },
            available: [
              { name: "mainnet", rpcUrl: "" },
              { name: "ghostnet", rpcUrl: "" },
              { name: "testnet", rpcUrl: "" },
            ],
          },
        };

        const expectedState = {
          networks: {
            current: { name: "mainnet", rpcUrl: "https://mainnet.tezos.ecadinfra.com" },
            available: [
              { name: "mainnet", rpcUrl: "https://mainnet.tezos.ecadinfra.com" },
              { name: "ghostnet", rpcUrl: "https://ghostnet.tezos.ecadinfra.com" },
              { name: "testnet", rpcUrl: "" }, // Unchanged
            ],
          },
        };

        const migratedState = migration(initialState);

        expect(migratedState).toEqual(expectedState);
      });

      it("should update rpcUrl for ghostnet", () => {
        const initialState = {
          networks: {
            current: { name: "ghostnet", rpcUrl: "" },
            available: [
              { name: "mainnet", rpcUrl: "" },
              { name: "ghostnet", rpcUrl: "" },
              { name: "testnet", rpcUrl: "" },
            ],
          },
        };

        const expectedState = {
          networks: {
            current: { name: "ghostnet", rpcUrl: "https://ghostnet.tezos.ecadinfra.com" },
            available: [
              { name: "mainnet", rpcUrl: "https://mainnet.tezos.ecadinfra.com" },
              { name: "ghostnet", rpcUrl: "https://ghostnet.tezos.ecadinfra.com" },
              { name: "testnet", rpcUrl: "" }, // Unchanged
            ],
          },
        };

        const migratedState = migration(initialState);

        expect(migratedState).toEqual(expectedState);
      });
    });

    describe("11", () => {
      const migration = runMigration11;

      it("replaces ghostnet with shadownet and fixes the mainnet RPC", () => {
        const initialState: Migration11State = {
          networks: {
            current: { name: "ghostnet", rpcUrl: "https://ghostnet.tezos.ecadinfra.com" },
            available: [
              { name: "mainnet", rpcUrl: "https://mainnet.tezos.ecadinfra.com" },
              { name: "ghostnet", rpcUrl: "https://ghostnet.tezos.ecadinfra.com" },
              { name: "testnet", rpcUrl: "" },
            ],
          },
          assets: {
            accountStates: { tz1Ghostnet: { balance: 1000000 } },
          },
        };

        const migratedState = migration(initialState);

        expect(migratedState.networks.current).toEqual(SHADOWNET);
        expect(migratedState.assets?.accountStates).toEqual({});
        expect(migratedState.networks.available).toEqual([
          { name: "mainnet", rpcUrl: "https://rpc.tzbeta.net" },
          SHADOWNET,
          { name: "testnet", rpcUrl: "" }, // Unchanged
        ]);
      });

      it("keeps a custom mainnet RPC and non-ghostnet current network", () => {
        const initialState: Migration11State = {
          networks: {
            current: { name: "mainnet", rpcUrl: "https://my-own-rpc.example.com" },
            available: [{ name: "mainnet", rpcUrl: "https://my-own-rpc.example.com" }],
          },
        };

        const migratedState = migration(initialState);

        expect(migratedState.networks.current.rpcUrl).toEqual("https://my-own-rpc.example.com");
        expect(migratedState.networks.available).toEqual([
          { name: "mainnet", rpcUrl: "https://my-own-rpc.example.com" },
        ]);
      });

      it("drops ghostnet instead of duplicating an existing shadownet", () => {
        const initialState: Migration11State = {
          networks: {
            current: { name: "mainnet", rpcUrl: "https://rpc.tzbeta.net" },
            available: [
              { name: "mainnet", rpcUrl: "https://rpc.tzbeta.net" },
              SHADOWNET,
              { name: "ghostnet", rpcUrl: "https://ghostnet.tezos.ecadinfra.com" },
            ],
          },
        };

        const migratedState = migration(initialState);

        expect(migratedState.networks.available).toEqual([
          { name: "mainnet", rpcUrl: "https://rpc.tzbeta.net" },
          SHADOWNET,
        ]);
      });

      it("migrates legacy protocolSettings and seeds shadownet defaults", () => {
        const initialState: Migration11State = {
          networks: {
            current: { name: "ghostnet", rpcUrl: "https://ghostnet.tezos.ecadinfra.com" },
            available: [
              { name: "mainnet", rpcUrl: "https://mainnet.tezos.ecadinfra.com" },
              { name: "ghostnet", rpcUrl: "https://ghostnet.tezos.ecadinfra.com" },
            ],
          },
          protocolSettings: {
            mainnet: { maxSlashingPeriod: 2, consensusRightsDelay: 2 },
            ghostnet: { maxSlashingPeriod: 2, consensusRightsDelay: 2 },
          },
        };

        const migratedState = migration(initialState);

        expect(migratedState.protocolSettings).toEqual({
          mainnet: { unstakeFinalizationDelay: 4, consensusRightsDelay: 2 },
          shadownet: { unstakeFinalizationDelay: 4, consensusRightsDelay: 2 },
        });
      });

      it("renames a user-defined shadownet profile so it stays editable alongside built-in shadownet", () => {
        const customShadownet = {
          name: "shadownet",
          rpcUrl: "https://my-shadownet-rpc.example.com",
          tzktApiUrl: "https://my-shadownet-tzkt.example.com",
          tzktExplorerUrl: "https://shadownet.tzkt.io",
          buyTezUrl: "https://faucet.shadownet.teztnets.com/",
        };
        const initialState: Migration11State = {
          networks: {
            current: customShadownet,
            available: [
              { name: "mainnet", rpcUrl: "https://rpc.tzbeta.net" },
              customShadownet,
              { name: "ghostnet", rpcUrl: "https://ghostnet.tezos.ecadinfra.com" },
            ],
          },
        };

        const migratedState = migration(initialState);

        expect(migratedState.networks.current).toEqual({
          ...customShadownet,
          name: "shadownet (custom)",
        });
        expect(migratedState.networks.available).toEqual([
          { name: "mainnet", rpcUrl: "https://rpc.tzbeta.net" },
          { ...customShadownet, name: "shadownet (custom)" },
          SHADOWNET,
        ]);
      });
    });

    describe("12", () => {
      it("removes polled server slices and preserves multisig labelsMap", () => {
        const migratedState = mainStoreMigrations[12]!({
          assets: { accountStates: { tz1abc: { balance: 100 } } },
          protocolSettings: { mainnet: { unstakeFinalizationDelay: 4, consensusRightsDelay: 2 } },
          tokens: { mainnet: {} },
          multisigs: {
            items: [
              { address: { pkh: "KT1a" }, label: "Renamed Label" },
              { address: { pkh: "KT1b" }, label: "Other Label" },
            ],
            pendingOperations: { "0": [] },
            labelsMap: {
              KT1a: "Original Creation Label",
              KT1c: "Unpolled Map Label",
            },
          },
          contacts: { tz1x: { name: "Alice", pkh: "tz1x" } },
        });

        expect(migratedState).toEqual({
          multisigs: {
            labelsMap: {
              KT1a: "Renamed Label",
              KT1b: "Other Label",
              KT1c: "Unpolled Map Label",
            },
          },
          contacts: { tz1x: { name: "Alice", pkh: "tz1x" } },
        });
      });
    });
  });

  describe("account migrations", () => {
    test("2", () => {
      expect(
        accountsMigrations[2]!({ items: [{ ...mockSecretKeyAccount(0), curve: undefined }] })
      ).toEqual({
        items: [
          {
            ...mockSecretKeyAccount(0),
            curve: "ed25519",
          },
        ],
      });
    });

    test("4", () => {
      const ledgerAcc = { ...mockLedgerAccount(0), derivationPathTemplate: undefined };
      const ledgerAccWithLongPath = {
        ...mockLedgerAccount(1),
        derivationPath: "44'/1729'/0'/0'/0'",
        derivationPathTemplate: undefined,
      };
      const ledgerAccWithDerivationTemplate = {
        ...mockLedgerAccount(2),
        derivationPathTemplate: "44'/1729'/0'/?'/0'",
      };
      const ledgerAccWithCustomDerivationPath = {
        ...mockLedgerAccount(3),
        derivationPath: "44'/1729'/0'/123'",
        derivationPathTemplate: undefined,
      };
      const nonLedgerAcc = mockMnemonicAccount(4);
      expect(
        accountsMigrations[4]!({
          items: [
            ledgerAcc,
            ledgerAccWithLongPath,
            ledgerAccWithDerivationTemplate,
            ledgerAccWithCustomDerivationPath,
            nonLedgerAcc,
          ],
        })
      ).toEqual({
        items: [
          {
            ...ledgerAcc,
            derivationPathTemplate: "44'/1729'/?'/0'",
          },
          {
            ...ledgerAccWithLongPath,
            derivationPathTemplate: "44'/1729'/?'/0'/0'",
          },
          ledgerAccWithDerivationTemplate,
          {
            ...ledgerAccWithCustomDerivationPath,
            derivationPathTemplate: undefined, // cannot guess
          },
          nonLedgerAcc,
        ],
      });
    });
  });

  describe("13", () => {
    it("keeps an unrenamed social account's email as its sign-in identity", () => {
      const google = mockSocialAccount(0, "dana.k@example.com");
      const email = mockSocialAccount(1, "dana@example.com", "email");

      expect(migrate([google, email])).toEqual({
        items: [
          { ...google, signInIdentity: "dana.k@example.com" },
          { ...email, signInIdentity: "dana@example.com" },
        ],
      });
    });

    it("leaves renamed and name-labelled social accounts for their next sign-in", () => {
      const renamed = mockSocialAccount(0, "Main");
      const reddit = mockSocialAccount(1, "dana_makes", "reddit");
      const spaced = mockSocialAccount(2, "Work @ Northwind");

      expect(migrate([renamed, reddit, spaced])).toEqual({ items: [renamed, reddit, spaced] });
    });

    it("does not overwrite an identity that is already stored", () => {
      const social = {
        ...mockSocialAccount(0, "old@example.com"),
        signInIdentity: "new@example.com",
      };

      expect(migrate([social])).toEqual({ items: [social] });
    });

    it("leaves other account types untouched, even with an email as label", () => {
      const others = [
        mockMnemonicAccount(0, { label: "dana@example.com" }),
        mockLedgerAccount(1, "dana@example.com"),
        mockSecretKeyAccount(2, "dana@example.com"),
      ];

      expect(migrate(others)).toEqual({ items: others });
    });

    it("does not touch the default account, which stores a masked label", () => {
      const state = {
        items: [mockSocialAccount(0, "dana.k@example.com")],
        defaultAccount: { ...mockSocialAccount(0, "da...@example.com"), pk: "********" },
      };

      expect(runAccountsMigration13(state)).toEqual({
        ...state,
        items: [{ ...state.items[0], signInIdentity: "dana.k@example.com" }],
      });
    });
  });

  test("8", () => {
    expect(
      accountsMigrations[8]!({
        items: [
          mockMnemonicAccount(0, { isVerified: false }),
          mockMnemonicAccount(1, { isVerified: false }),
          { ...mockSecretKeyAccount(2), isVerified: false },
        ],
      })
    ).toEqual({
      items: [
        mockMnemonicAccount(0, { isVerified: true }),
        mockMnemonicAccount(1, { isVerified: true }),
        { ...mockSecretKeyAccount(2), isVerified: false },
      ],
    });
  });
});
