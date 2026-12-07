import { contractsGet } from "@tzkt/sdk-api";
import { type Network, type RawPkh } from "@maroni/tezos";
import { withRateLimit } from "@maroni/tzkt";

import { type RawTzktMultisigBigMap, type RawTzktMultisigContract } from "./types";

export const TYPE_HASH = 1963879877;
export const CODE_HASH = -1890025422;
const MULTISIG_QUERY = {
  kind: { eq: "smart_contract" as const },
  typeHash: { eq: TYPE_HASH },
  codeHash: { eq: CODE_HASH },
};
const LIMIT = 10000;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isRawTzktMultisigContract = (value: unknown): value is RawTzktMultisigContract =>
  isRecord(value) &&
  typeof value["id"] === "number" &&
  typeof value["address"] === "string" &&
  isRecord(value["storage"]);

const isRawTzktMultisigBigMap = (value: unknown): value is RawTzktMultisigBigMap =>
  isRecord(value) && typeof value["bigmap"] === "number";

export const getAllMultisigContracts = async (network: Network) => {
  const contracts: RawTzktMultisigContract[] = [];
  for (let index = 0; ; index++) {
    const page: unknown[] = await withRateLimit(async () =>
      contractsGet(
        {
          ...MULTISIG_QUERY,
          includeStorage: true,
          limit: LIMIT,
          offset: { pg: index },
          select: { fields: [["id", "address", "storage"].join(",")] },
          sort: { asc: "id" },
        },
        {
          baseUrl: network.tzktApiUrl,
        }
      )
    );
    for (const item of page) {
      if (isRawTzktMultisigContract(item)) {
        contracts.push(item);
      }
    }
    if (page.length < LIMIT) {
      contracts.sort((a, b) => a.id - b.id);
      return contracts;
    }
  }
};

/**
 * Returns existing addresses for the given contract addresses list & the given network.
 *
 * @param network - network to fetch contracts from.
 * @param addresses - list of addresses to fetch contracts for.
 * @returns list of contract addresses that exist in the network.
 */
export const getExistingContracts = async (pkhs: RawPkh[], network: Network): Promise<RawPkh[]> => {
  const rows: unknown[] = await withRateLimit(async () =>
    contractsGet(
      {
        address: { in: [pkhs.join(",")] },
        select: { fields: ["address"] },
        limit: Math.min(LIMIT, pkhs.length),
      },
      {
        baseUrl: network.tzktApiUrl,
      }
    )
  );

  const addresses: RawPkh[] = [];
  for (const row of rows) {
    if (typeof row === "string") {
      addresses.push(row);
    } else if (isRecord(row) && typeof row["address"] === "string") {
      addresses.push(row["address"]);
    }
  }
  return addresses;
};

// get all pending operations for a multisig contract address specified by the big map id
export const getPendingOperationsForMultisigs = async (
  bigMaps: number[],
  network: Network
): Promise<RawTzktMultisigBigMap[]> =>
  withRateLimit(async () => {
    if (bigMaps.length === 0) {
      return [];
    }

    const url = `${network.tzktApiUrl}/v1/bigmaps/keys?active=true&bigmap.in=${bigMaps.join(
      ","
    )}&limit=10000`;
    const response = await fetch(url);
    const data: unknown = await response.json();
    if (!Array.isArray(data)) {
      return [];
    }
    return data.filter(isRawTzktMultisigBigMap);
  });
