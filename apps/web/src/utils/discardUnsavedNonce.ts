import { NONCE_NAME, WRAPPED_NONCE_KEY } from "@maroni/state";

/**
 * Removes only this setup's orphaned wrap, never one that might open saved accounts, and the root
 * record encrypted with its key, which nothing could read any more.
 */
export const discardUnsavedNonce = (createdWrap: string | null): void => {
  try {
    if (
      createdWrap !== null &&
      localStorage.getItem("maroni:persist:v1:accounts") === null &&
      localStorage.getItem("persist:accounts") === null &&
      localStorage.getItem(WRAPPED_NONCE_KEY) === createdWrap
    ) {
      localStorage.removeItem(WRAPPED_NONCE_KEY);
      localStorage.removeItem("maroni:persist:v1:root");
    }
  } finally {
    sessionStorage.removeItem(NONCE_NAME);
  }
};
