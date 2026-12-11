// Where social sign-in returns from the identity provider, and which Web3Auth project it asks for
// key shares. Both default to upstream Umami's deployment, so a build without overrides behaves
// exactly as before. A build overrides them the way apps/embed-iframe reads
// VITE_EMBED_ENVIRONMENT: Vite replaces import.meta.env at build time in every app that bundles
// this package.
//
// VITE_MARONI_OAUTH_BASE_URL: the directory that serves apps/oauth's redirect.html, ending in "/".
// VITE_MARONI_WEB3AUTH_CLIENT_ID: the Web3Auth client id whose dashboard lists that host and the
// wallet origins. The verifiers named in the IDP classes must belong to the same project.
import { viteEnv } from "./viteEnv";

export const DEFAULT_OAUTH_BASE_URL = "https://auth.umamiwallet.com/";
export const DEFAULT_WEB3_AUTH_CLIENT_ID =
  "BBQoFIabI50S1-0QsGHGTM4qID_FDjja0ZxIxKPyFqc0El--M-EG0c2giaBYVTVVE6RC9WCUzCJyW24aJrR_Lzc";

export const OAUTH_BASE_URL_ENV = "VITE_MARONI_OAUTH_BASE_URL";
export const WEB3_AUTH_CLIENT_ID_ENV = "VITE_MARONI_WEB3AUTH_CLIENT_ID";

const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);

export interface SocialAuthConfig {
  baseUrl: string;
  web3AuthClientId: string;
}

const configured = (env: Readonly<Record<string, unknown>> | undefined, name: string) => {
  const value = env?.[name];
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
};

const checkBaseUrl = (value: string): string => {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${OAUTH_BASE_URL_ENV} is not a URL: ${value}`);
  }
  const local = url.protocol === "http:" && LOCAL_HOSTNAMES.has(url.hostname);
  if (url.protocol !== "https:" && !local) {
    throw new Error(`${OAUTH_BASE_URL_ENV} must use https (http only for localhost): ${value}`);
  }
  if (url.username !== "" || url.password !== "" || url.search !== "" || url.hash !== "") {
    throw new Error(
      `${OAUTH_BASE_URL_ENV} must not carry credentials, a query or a hash: ${value}`
    );
  }
  if (!url.pathname.endsWith("/")) {
    throw new Error(`${OAUTH_BASE_URL_ENV} must end with "/": ${value}`);
  }
  return url.href;
};

export const resolveSocialAuthConfig = (
  env: Readonly<Record<string, unknown>> | undefined
): SocialAuthConfig => {
  const baseUrl = configured(env, OAUTH_BASE_URL_ENV);
  const web3AuthClientId = configured(env, WEB3_AUTH_CLIENT_ID_ENV);
  if (baseUrl === undefined && web3AuthClientId === undefined) {
    return { baseUrl: DEFAULT_OAUTH_BASE_URL, web3AuthClientId: DEFAULT_WEB3_AUTH_CLIENT_ID };
  }
  // The redirect host is registered in the Web3Auth project and with the identity providers, so
  // one without the other cannot work and would only send users through a half-moved flow.
  if (baseUrl === undefined || web3AuthClientId === undefined) {
    throw new Error(`Set both ${OAUTH_BASE_URL_ENV} and ${WEB3_AUTH_CLIENT_ID_ENV}, or neither.`);
  }
  return { baseUrl: checkBaseUrl(baseUrl), web3AuthClientId };
};

export const socialAuthConfig = (): SocialAuthConfig => resolveSocialAuthConfig(viteEnv());
