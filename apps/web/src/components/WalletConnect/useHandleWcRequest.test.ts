import { describe, expect, it } from "vitest";

import { getWalletConnectAlgo } from "./useHandleWcRequest";

describe("getWalletConnectAlgo", () => {
  it("maps each Tezos implicit address prefix to its signing algorithm", () => {
    expect(getWalletConnectAlgo("tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb")).toBe("ed25519");
    expect(getWalletConnectAlgo("tz2BFTyPeYRzxd5aiBchbXN3WCZhx7BqbMBq")).toBe("secp256k1");
    expect(getWalletConnectAlgo("tz3WXYtyDUNL91qfiCJtVUX746QpNv5i5ve5")).toBe("p256");
    expect(getWalletConnectAlgo("tz4G8d812345678901234567890123456789")).toBe("bls");
    expect(getWalletConnectAlgo("tz5M24YCr6jPP3Uk5zkiPjtMkWC3tdok7YXg")).toBe("mldsa44");
  });
});
