import type { UserData } from "@maroni/embed";

import { sendResponse, setResponseTargetOrigin } from "./utils";

const sampleUser: UserData = {
  pk: "edpkTest",
  pkh: "tz1Test",
  typeOfLogin: "google",
  id: "user-1",
};

describe("embed-iframe sendResponse origin pinning", () => {
  afterEach(() => {
    setResponseTargetOrigin("");
  });

  test("posts init_complete without userData and refuses wildcard targetOrigin for data responses", () => {
    const postMessageSpy = vi.spyOn(window.parent, "postMessage").mockImplementation(() => {});

    sendResponse({ type: "init_complete" });
    expect(postMessageSpy).toHaveBeenCalledExactlyOnceWith(
      JSON.stringify({ type: "init_complete" }),
      "*"
    );

    // Without an established or explicit origin, userData responses are never sent to "*".
    sendResponse({ type: "config_response", userData: sampleUser });
    expect(postMessageSpy).toHaveBeenCalledTimes(1);

    // Explicit "*" or non-origin strings are rejected for data responses.
    sendResponse({ type: "config_response", userData: sampleUser }, "*");
    setResponseTargetOrigin("*");
    sendResponse({ type: "config_response", userData: sampleUser });
    setResponseTargetOrigin("https://dapp.example/path");
    sendResponse({ type: "config_response", userData: sampleUser });
    expect(postMessageSpy).toHaveBeenCalledTimes(1);

    // With an established origin, responses target that exact origin.
    setResponseTargetOrigin("https://dapp.example");
    sendResponse({ type: "config_response", userData: sampleUser });
    expect(postMessageSpy).toHaveBeenLastCalledWith(
      JSON.stringify({ type: "config_response", userData: sampleUser }),
      "https://dapp.example"
    );

    postMessageSpy.mockRestore();
  });
});
