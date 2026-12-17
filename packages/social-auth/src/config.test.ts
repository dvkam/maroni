import CustomAuth from "@toruslabs/customauth";

import {
  DEFAULT_OAUTH_BASE_URL,
  DEFAULT_WEB3_AUTH_CLIENT_ID,
  resolveSocialAuthConfig,
  socialAuthConfig,
} from "./config";
import { GoogleAuth } from "./GoogleAuth";

vi.mock("@toruslabs/customauth", () => ({
  default: vi.fn(function () {
    return {
      init: vi.fn().mockResolvedValue(undefined),
      triggerAggregateLogin: vi.fn().mockRejectedValue(new Error("stop before the popup")),
    };
  }),
}));

const BASE_URL = "VITE_MARONI_OAUTH_BASE_URL";
const CLIENT_ID = "VITE_MARONI_WEB3AUTH_CLIENT_ID";

const torusArgs = async () => {
  await expect(new GoogleAuth().login()).rejects.toThrow("stop before the popup");
  return vi.mocked(CustomAuth).mock.calls[0]![0];
};

describe("social sign-in client", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("uses upstream's redirect host and Web3Auth client id by default", async () => {
    expect(await torusArgs()).toMatchObject({
      baseUrl: "https://auth.umamiwallet.com/",
      redirectPathName: "redirect.html",
      web3AuthClientId: DEFAULT_WEB3_AUTH_CLIENT_ID,
    });
  });

  it("uses the host and client id the build configures", async () => {
    vi.stubEnv(BASE_URL, "https://auth.wallet.test/");
    vi.stubEnv(CLIENT_ID, "client-1");

    expect(await torusArgs()).toMatchObject({
      baseUrl: "https://auth.wallet.test/",
      web3AuthClientId: "client-1",
    });
  });

  it("fails the sign-in when only one of the two is configured", async () => {
    vi.stubEnv(BASE_URL, "https://auth.wallet.test/");

    await expect(new GoogleAuth().login()).rejects.toThrow(/or neither/);
    expect(CustomAuth).not.toHaveBeenCalled();
  });
});

describe("social auth config", () => {
  it("keeps upstream's host and Web3Auth project when nothing is configured", () => {
    const upstream = {
      baseUrl: DEFAULT_OAUTH_BASE_URL,
      web3AuthClientId: DEFAULT_WEB3_AUTH_CLIENT_ID,
    };
    expect(resolveSocialAuthConfig(undefined)).toEqual(upstream);
    expect(resolveSocialAuthConfig({})).toEqual(upstream);
    expect(resolveSocialAuthConfig({ [BASE_URL]: " ", [CLIENT_ID]: "" })).toEqual(upstream);
    expect(socialAuthConfig()).toEqual(upstream);
    expect(upstream.baseUrl).toBe("https://auth.umamiwallet.com/");
  });

  it("uses the configured host and client id", () => {
    expect(
      resolveSocialAuthConfig({ [BASE_URL]: "https://auth.wallet.test/", [CLIENT_ID]: "client-1" })
    ).toEqual({ baseUrl: "https://auth.wallet.test/", web3AuthClientId: "client-1" });
    expect(
      resolveSocialAuthConfig({ [BASE_URL]: "http://localhost:4000/oauth/", [CLIENT_ID]: "dev" })
    ).toEqual({ baseUrl: "http://localhost:4000/oauth/", web3AuthClientId: "dev" });
  });

  it("refuses a half-configured build", () => {
    expect(() => resolveSocialAuthConfig({ [BASE_URL]: "https://auth.wallet.test/" })).toThrow(
      "Set both VITE_MARONI_OAUTH_BASE_URL and VITE_MARONI_WEB3AUTH_CLIENT_ID, or neither."
    );
    expect(() => resolveSocialAuthConfig({ [CLIENT_ID]: "client-1" })).toThrow(/or neither/);
  });

  it.each([
    ["not a URL", "auth.wallet.test/"],
    ["http on a public host", "http://auth.wallet.test/"],
    ["credentials", "https://user:pass@auth.wallet.test/"],
    ["a query", "https://auth.wallet.test/?x=1"],
    ["a path without a trailing slash", "https://auth.wallet.test/oauth"],
  ])("rejects a base URL with %s", (_, value) => {
    expect(() => resolveSocialAuthConfig({ [BASE_URL]: value, [CLIENT_ID]: "client-1" })).toThrow(
      /VITE_MARONI_OAUTH_BASE_URL/
    );
  });
});
