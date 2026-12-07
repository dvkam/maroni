import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

import ts from "typescript";

const { outputText } = ts.transpileModule(
  readFileSync(new URL("./EmbeddedComponent.tsx", import.meta.url), "utf8"),
  {
    fileName: "EmbeddedComponent.tsx",
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }
);

/**
 * @param {Record<string, unknown> | null} userData
 */
function requestSignature(userData) {
  /** @type {Array<() => void>} */
  const effects = [];
  /** @type {Array<{ type?: string; error?: string }>} */
  const responses = [];
  /** @type {Array<unknown[]>} */
  const approvals = [];
  const origin = "https://signing-client.example";
  /** @type {((event: { origin: string; data: string }) => void) | undefined} */
  let onMessage;
  /** @type {{ EmbeddedComponent?: () => unknown }} */
  const exports = {};
  /** @type {Record<string, unknown>} */
  const modules = {
    "react/jsx-runtime": { jsx: () => null, jsxs: () => null },
    react: {
      useEffect: (/** @type {() => void} */ effect) => effects.push(effect),
      useCallback: (/** @type {unknown} */ fn) => fn,
    },
    "@maroni/components/ui": { useColorMode: () => ({}) },
    "@trilitech-umami/umami-embed": { toMatchingResponseType: () => "sign_response" },
    "./ClientsPermissions": {
      getPermissionsForOrigin: (/** @type {string} */ candidate) =>
        candidate === origin ? { signPayload: true } : null,
    },
    "./loginModalHooks": { useLoginModal: () => ({}) },
    "./operationModalHooks": { useOperationModal: () => ({}) },
    "./signPayloadModalHooks": {
      useSignPayloadModal: () => ({
        onOpen: (/** @type {unknown[]} */ ...args) => approvals.push(args),
      }),
    },
    "./utils": {
      sendResponse: (/** @type {{ type?: string; error?: string }} */ response) =>
        responses.push(response),
    },
    "./EmbeddedComponent.scss": {},
    "./EmbedAppContext": {
      useEmbedApp: () => ({
        getNetwork: () => "mainnet",
        getUserData: () => userData,
        setDAppOrigin: () => undefined,
      }),
    },
    "./env": { ENVIRONMENT: "mainnet" },
  };
  runInNewContext(outputText, {
    exports,
    /** @param {string} name */
    require(name) {
      assert.ok(Object.hasOwn(modules, name), `Unexpected module: ${name}`);
      return modules[name];
    },
    window: {
      /**
       * @param {string} type
       * @param {(event: { origin: string; data: string }) => void} handler
       */
      addEventListener(type, handler) {
        if (type === "message") {
          onMessage = handler;
        }
      },
    },
  });
  assert.equal(typeof exports.EmbeddedComponent, "function");
  exports.EmbeddedComponent();
  for (const effect of effects) {
    effect();
  }
  assert.equal(typeof onMessage, "function");
  responses.length = 0;
  onMessage({
    origin,
    data: JSON.stringify({ type: "sign_request", signingType: "raw", payload: "0501" }),
  });
  return { responses, approvals };
}

void test("rejects a signed-out mainnet signature request before opening approval", () => {
  const { responses, approvals } = requestSignature(null);
  assert.equal(responses.length, 1);
  assert.equal(responses[0].type, "sign_response");
  assert.equal(responses[0].error, "no_login_data");
  assert.deepEqual(approvals, []);
});

void test("opens signature approval for a signed-in mainnet user", () => {
  const { responses, approvals } = requestSignature({});
  assert.deepEqual(responses, []);
  assert.deepEqual(approvals, [["raw", "0501"]]);
});
