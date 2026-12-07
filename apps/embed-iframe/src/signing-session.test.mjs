import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

import { transformSync } from "esbuild";

const { code: outputText } = transformSync(
  readFileSync(new URL("./EmbeddedComponent.tsx", import.meta.url), "utf8"),
  {
    loader: "tsx",
    format: "cjs",
    jsx: "automatic",
  }
);

function requestSignature(userData) {
  const effects = [];
  const responses = [];
  const approvals = [];
  const origin = "https://signing-client.example";
  let onMessage;
  const moduleObj = { exports: {} };
  const modules = {
    "react/jsx-runtime": { jsx: () => null, jsxs: () => null },
    react: { useEffect: effect => effects.push(effect) },
    "@maroni/components/ui": { useColorMode: () => ({}) },
    "@trilitech-umami/umami-embed": { toMatchingResponseType: () => "sign_response" },
    "./ClientsPermissions": {
      getPermissionsForOrigin: candidate => (candidate === origin ? { signPayload: true } : null),
    },
    "./loginModalHooks": { useLoginModal: () => ({}) },
    "./operationModalHooks": { useOperationModal: () => ({}) },
    "./signPayloadModalHooks": {
      useSignPayloadModal: () => ({ onOpen: (...args) => approvals.push(args) }),
    },
    "./utils": { sendResponse: response => responses.push(response) },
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
    module: moduleObj,
    exports: moduleObj.exports,
    require(name) {
      assert.ok(Object.hasOwn(modules, name), `Unexpected module: ${name}`);
      return modules[name];
    },
    window: {
      addEventListener(type, handler) {
        if (type === "message") {
          onMessage = handler;
        }
      },
    },
  });
  moduleObj.exports.EmbeddedComponent();
  effects.forEach(effect => effect());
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
