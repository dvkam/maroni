import { PrefixV2, b58Encode } from "@taquito/utils";
import { type LoginParams } from "@web3auth/react-native-sdk";

import { web3auth } from "./AuthClient";

/**
 * Abstract class that's responsible for the social auth process
 * using Web3Auth SDK instead of Torus
 */
export abstract class Auth {
  protected abstract getLoginParams(): LoginParams;

  async login(): Promise<{
    privateKey: string;
    userInfo: {
      email?: string;
      name?: string;
      profileImage?: string;
      verifierId?: string;
    };
  }> {
    try {
      if (!web3auth.connected) {
        await web3auth.init();
      }

      const loginParams = this.getLoginParams();
      await web3auth.login(loginParams);
    } catch (error) {
      console.error("Error logging in with Web3Auth:", error);
      throw error;
    }

    const userInfo = web3auth.userInfo();

    const privateKey = (await web3auth.provider?.request({
      method: "private_key",
    })) as string;

    const verifierId = userInfo?.verifierId || userInfo?.name;
    return {
      privateKey,
      userInfo: {
        ...(userInfo?.email !== undefined ? { email: userInfo.email } : {}),
        ...(userInfo?.name !== undefined ? { name: userInfo.name } : {}),
        ...(userInfo?.profileImage !== undefined ? { profileImage: userInfo.profileImage } : {}),
        ...(verifierId !== undefined ? { verifierId } : {}),
      },
    };
  }

  async logout() {
    try {
      if (!web3auth.connected) {
        await web3auth.init();
      }

      await web3auth.logout();
    } catch (error) {
      console.error("Error logging out with Web3Auth:", error);
      throw error;
    }
  }

  async getCredentials(): Promise<{
    secretKey: string;
    id: string;
    name?: string;
    email?: string;
    imageUrl?: string;
  }> {
    const { privateKey, userInfo } = await this.login();

    const secretKey = b58Encode(privateKey, PrefixV2.Secp256k1SecretKey);

    return {
      secretKey,
      id: userInfo.verifierId || userInfo.name || "",
      ...(userInfo.name !== undefined ? { name: userInfo.name } : {}),
      ...(userInfo.email !== undefined ? { email: userInfo.email } : {}),
      ...(userInfo.profileImage !== undefined ? { imageUrl: userInfo.profileImage } : {}),
    };
  }
}
