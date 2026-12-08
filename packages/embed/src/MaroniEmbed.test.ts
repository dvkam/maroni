import { SigningType, TezosOperationType } from "@ecadlabs/beacon-types";

import { MaroniEmbed } from "./MaroniEmbed";
import type { ResponseMessage, UserData } from "./protocol";

const IFRAME_ORIGIN = "https://embed.example";
const IFRAME_URL = `${IFRAME_ORIGIN}/wallet`;

const sampleUser: UserData = {
  pk: "edpkSample",
  pkh: "tz1Sample",
  typeOfLogin: "google",
  id: "user-1",
  name: "Bob",
};

const getMountedIframe = (): HTMLIFrameElement => {
  const iframe = document.getElementById("maroni-embed-iframe");
  if (!(iframe instanceof HTMLIFrameElement)) {
    throw new Error("Expected mounted Maroni iframe");
  }
  return iframe;
};

const dispatchFromIframe = (
  payload: ResponseMessage | string,
  overrides: { origin?: string; source?: MessageEventSource | null } = {}
) => {
  const iframe = getMountedIframe();
  const data = typeof payload === "string" ? payload : JSON.stringify(payload);
  window.dispatchEvent(
    new MessageEvent("message", {
      origin: overrides.origin ?? IFRAME_ORIGIN,
      source: overrides.source !== undefined ? overrides.source : iframe.contentWindow,
      data,
    })
  );
};

const flushMicrotasks = async () => {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
  }
};

const initEmbed = async (
  embed: MaroniEmbed,
  options: {
    configResponse?: ResponseMessage;
    loginOptions?: ("google" | "reddit" | "twitter" | "facebook")[];
    timeoutMs?: number;
  } = {}
) => {
  const initPromise = embed.init({
    network: "ghostnet",
    iframeUrl: IFRAME_URL,
    timeoutMs: options.timeoutMs ?? 500,
    ...(options.loginOptions !== undefined ? { loginOptions: options.loginOptions } : {}),
  });

  const iframe = getMountedIframe();
  const postMessageSpy = vi.spyOn(iframe.contentWindow!, "postMessage");

  dispatchFromIframe({ type: "init_complete" });
  await flushMicrotasks();
  dispatchFromIframe(options.configResponse ?? { type: "config_response" });

  await initPromise;
  return { iframe, postMessageSpy };
};

describe("MaroniEmbed", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  test("completes init, login, send, sign, logout, and destroy with explicit origin", async () => {
    const embed = new MaroniEmbed();
    const { iframe, postMessageSpy } = await initEmbed(embed);

    expect(embed.isInitialized).toBe(true);
    expect(embed.isLoggedIn).toBe(false);
    expect(postMessageSpy).toHaveBeenCalledWith(
      JSON.stringify({
        type: "config_request",
        config: { network: "ghostnet", logsLevel: "none" },
      }),
      IFRAME_ORIGIN
    );

    const loginPromise = embed.login();
    await Promise.resolve();
    expect(iframe.style.display).toBe("block");
    dispatchFromIframe({ type: "login_response", ...sampleUser });
    const loggedInUser = await loginPromise;

    expect(loggedInUser).toEqual(sampleUser);
    expect(embed.user).toEqual(sampleUser);
    expect(iframe.style.display).toBe("none");

    const opPromise = embed.send([
      { kind: TezosOperationType.TRANSACTION, destination: "tz1dest", amount: "500" },
    ]);
    await flushMicrotasks();
    expect(iframe.style.display).toBe("none");
    dispatchFromIframe({ type: "computation_completed_response" });
    await flushMicrotasks();
    expect(iframe.style.display).toBe("block");
    dispatchFromIframe({ type: "operation_response", opHash: "opTestHash" });
    await expect(opPromise).resolves.toBe("opTestHash");
    expect(iframe.style.display).toBe("none");

    const signPromise = embed.sign(SigningType.RAW, "0501");
    await Promise.resolve();
    dispatchFromIframe({
      type: "sign_response",
      signingType: SigningType.RAW,
      signature: "edsigTest",
    });
    await expect(signPromise).resolves.toEqual({
      type: "sign_response",
      signingType: SigningType.RAW,
      signature: "edsigTest",
    });

    const logoutPromise = embed.logout();
    await Promise.resolve();
    dispatchFromIframe({ type: "logout_response" });
    await logoutPromise;
    expect(embed.isLoggedIn).toBe(false);
    expect(embed.user).toBeNull();

    for (const call of postMessageSpy.mock.calls) {
      expect(call[1]).toBe(IFRAME_ORIGIN);
    }

    embed.destroy();
    expect(embed.isInitialized).toBe(false);
    expect(document.getElementById("maroni-embed-iframe")).toBeNull();
  });

  test("ignores wrong origin, wrong source, malformed data, and mismatched response types", async () => {
    const embed = new MaroniEmbed();
    await initEmbed(embed);

    const loginPromise = embed.login();
    await Promise.resolve();

    // Wrong origin
    dispatchFromIframe(
      { type: "login_response", ...sampleUser },
      { origin: "https://evil.example" }
    );
    // Wrong window source
    dispatchFromIframe({ type: "login_response", ...sampleUser }, { source: window });
    // Malformed payload
    dispatchFromIframe("{bad json");
    // Unrelated response type
    dispatchFromIframe({ type: "logout_response" });

    // Still pending until a valid login_response arrives from the iframe window and origin.
    expect(embed.isLoggedIn).toBe(false);

    dispatchFromIframe({ type: "login_response", ...sampleUser });
    await expect(loginPromise).resolves.toEqual(sampleUser);

    embed.destroy();
  });

  test("rejects with formatted error on FailedResponse and hides the iframe", async () => {
    const embed = new MaroniEmbed();
    const { iframe } = await initEmbed(embed);

    const loginPromise = embed.login();
    await Promise.resolve();
    expect(iframe.style.display).toBe("block");

    dispatchFromIframe({
      type: "login_response",
      error: "login_failed",
      errorMessage: "User closed the modal",
    });

    await expect(loginPromise).rejects.toThrow("login_failed: User closed the modal");
    expect(iframe.style.display).toBe("none");

    embed.destroy();
  });

  test("rejects send immediately when pre-estimation fails with an operation_response error", async () => {
    const embed = new MaroniEmbed();
    await initEmbed(embed, {
      configResponse: { type: "config_response", userData: sampleUser },
    });

    const opPromise = embed.send([
      { kind: TezosOperationType.TRANSACTION, destination: "tz1dest", amount: "100" },
    ]);
    await flushMicrotasks();

    dispatchFromIframe({
      type: "operation_response",
      error: "no_permissions",
      errorMessage: "No permissions found for operation actions",
    });

    await expect(opPromise).rejects.toThrow(
      "no_permissions: No permissions found for operation actions"
    );

    embed.destroy();
  });

  test("serializes queued requests and cleans up listener and pending wait on destroy", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const embed = new MaroniEmbed();
    const initPromise = embed.init({
      network: "ghostnet",
      iframeUrl: IFRAME_URL,
      logsLevel: "warn",
      timeoutMs: 500,
    });
    const iframe = getMountedIframe();
    dispatchFromIframe({ type: "init_complete" });
    await flushMicrotasks();
    dispatchFromIframe({ type: "config_response", userData: sampleUser });
    await initPromise;

    const firstSign = embed.sign(SigningType.RAW, "01");
    const secondSign = embed.sign(SigningType.RAW, "02");
    await flushMicrotasks();

    dispatchFromIframe("{malformed");
    expect(warnSpy).toHaveBeenCalledTimes(1);

    dispatchFromIframe({
      type: "sign_response",
      signingType: SigningType.RAW,
      signature: "edsig-first",
    });
    await expect(firstSign).resolves.toMatchObject({ signature: "edsig-first" });

    // Second request is now active; destroying rejects it cleanly and aborts the listener.
    await flushMicrotasks();
    const iframeWindow = iframe.contentWindow;
    embed.destroy();
    await expect(secondSign).rejects.toThrow("Maroni Embed was destroyed.");
    expect(document.getElementById("maroni-embed-iframe")).toBeNull();

    // Dispatching another message after destroy must not invoke the old listener.
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: IFRAME_ORIGIN,
        source: iframeWindow,
        data: "{malformed-after-destroy",
      })
    );
    expect(warnSpy).toHaveBeenCalledTimes(1);
    warnSpy.mockRestore();
  });

  test("ignores stored userData during init when typeOfLogin is excluded by loginOptions", async () => {
    const embed = new MaroniEmbed();
    await initEmbed(embed, {
      configResponse: { type: "config_response", userData: sampleUser },
      loginOptions: ["twitter"],
    });

    expect(embed.isInitialized).toBe(true);
    expect(embed.isLoggedIn).toBe(false);
    expect(embed.user).toBeNull();

    embed.destroy();
  });

  test("cleans up iframe and allows retry if init times out", async () => {
    vi.useFakeTimers();
    try {
      const embed = new MaroniEmbed();
      const failingInit = embed.init({
        network: "ghostnet",
        iframeUrl: IFRAME_URL,
        timeoutMs: 100,
      });

      expect(document.getElementById("maroni-embed-iframe")).not.toBeNull();
      await Promise.all([
        expect(failingInit).rejects.toThrow("Wait for init_complete has timed out"),
        vi.advanceTimersByTimeAsync(100),
      ]);

      expect(embed.isInitialized).toBe(false);
      expect(document.getElementById("maroni-embed-iframe")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  test("rejects invalid iframe URLs, non-https remote URLs, and invalid config upfront", async () => {
    const embed = new MaroniEmbed();
    await expect(
      embed.init({ network: "mainnet", iframeUrl: "http://localhost:5173" })
    ).rejects.toThrow("Local HTTP iframeUrl is only available for ghostnet network.");
    await expect(
      embed.init({ network: "ghostnet", iframeUrl: IFRAME_URL, loginOptions: [] })
    ).rejects.toThrow("Login options must include at least one login type value.");
    await expect(
      embed.init({ network: "ghostnet", iframeUrl: "javascript:alert(1)" })
    ).rejects.toThrow("Maroni iframeUrl must use https");
    await expect(
      embed.init({ network: "ghostnet", iframeUrl: "http://evil.example/embed" })
    ).rejects.toThrow("Maroni iframeUrl must use https");
    await expect(
      embed.init({ network: "ghostnet", iframeUrl: "https://user:pass@embed.example" })
    ).rejects.toThrow("Maroni iframeUrl must not contain credentials.");
    expect(document.getElementById("maroni-embed-iframe")).toBeNull();
  });
});
