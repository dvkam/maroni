import { PrefixV2, b58Encode } from "@taquito/utils";
import CustomAuth from "@toruslabs/customauth";

import { type IDP } from "./types";

const WEB3_AUTH_CLIENT_ID =
  "BBQoFIabI50S1-0QsGHGTM4qID_FDjja0ZxIxKPyFqc0El--M-EG0c2giaBYVTVVE6RC9WCUzCJyW24aJrR_Lzc";

type SocialLoginUserInfo = {
  email?: string | undefined;
  name?: string | undefined;
  profileImage?: string | undefined;
  verifierId?: string | undefined;
};

export type SocialLoginResult = {
  finalKeyData: { privKey?: string | undefined };
  oAuthKeyData: { privKey?: string | undefined };
  userInfo: SocialLoginUserInfo | SocialLoginUserInfo[];
};

/**
 * Abstract class that's responsible for the social auth process
 *
 * the details are defined in the subclasses.
 */
export abstract class Auth {
  abstract idpName: IDP;
  abstract clientId: string;

  /* istanbul ignore next */
  protected async withTorusClient<T>(login: (torus: CustomAuth) => Promise<T>): Promise<T> {
    const torusArgs: ConstructorParameters<typeof CustomAuth>[0] = {
      web3AuthClientId: WEB3_AUTH_CLIENT_ID,
      baseUrl: "https://auth.umamiwallet.com/",
      redirectPathName: "redirect.html",
      uxMode: "popup",
      network: "mainnet",
    };
    // Hack to enable reusing of the single redirect.html across different surfaces (e.g., desktop, mobile, embed).
    // @toruslabs/customauth types redirectToOpener as boolean, but redirect.html requires the opener origin string.
    Object.assign(torusArgs, { redirectToOpener: window.location.origin });
    const torus = new CustomAuth(torusArgs);

    // With both options set, Torus initializes synchronously before the popup needs user activation.
    const initialized = torus.init({ skipSw: true, skipPrefetch: true });
    const [, result] = await Promise.all([initialized, login(torus)]);
    return result;
  }

  abstract login(): Promise<SocialLoginResult>;

  async getCredentials(): Promise<{
    secretKey: string;
    id: string;
    name?: string | undefined;
    email?: string | undefined;
    imageUrl?: string | undefined;
  }> {
    const loginResult = await this.login();
    const finalPrivKey = loginResult.finalKeyData.privKey;
    const privateKey =
      finalPrivKey !== undefined && finalPrivKey !== ""
        ? finalPrivKey
        : (loginResult.oAuthKeyData.privKey ?? "");
    const secretKey = b58Encode(privateKey, PrefixV2.Secp256k1SecretKey);

    const userInfo = Array.isArray(loginResult.userInfo)
      ? loginResult.userInfo[0]
      : loginResult.userInfo;

    if (!userInfo) {
      throw new Error("Missing user info from social login");
    }

    const id =
      userInfo.verifierId !== undefined && userInfo.verifierId !== ""
        ? userInfo.verifierId
        : (userInfo.name ?? "");

    return {
      secretKey,
      id,
      name: userInfo.name,
      email: userInfo.email,
      imageUrl: userInfo.profileImage,
    };
  }
}
