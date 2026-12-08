import type { PartialTezosOperation, SigningType } from "@ecadlabs/beacon-types";

import { MaroniIframe } from "./MaroniIframe";
import {
  type LogsLevel,
  type MaroniEmbedConfig,
  type Network,
  type ResponseType,
  type SignResponse,
  type SuccessResponseMessage,
  type UserData,
  isFailedResponse,
  parseResponseMessage,
} from "./protocol";

const DEFAULT_TIMEOUT_MS = 50_000;
const DEFAULT_INTERACTIVE_TIMEOUT_MS = 5 * 60 * 1000;
const MAINNET_IFRAME_URL = "https://maroni-embed-iframe.vercel.app";
const GHOSTNET_IFRAME_URL = "https://maroni-embed-iframe-ghostnet.vercel.app";
const LOCAL_IFRAME_URL = "http://localhost:5173";

interface PendingResponse {
  expectedType: ResponseType;
  failureTypes: readonly ResponseType[];
  resolve: (response: SuccessResponseMessage) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface EmbedSession {
  iframe: MaroniIframe;
  abortController: AbortController;
  queue: ActionQueue;
  timeoutMs: number;
  interactiveTimeoutMs: number;
  logsLevel: LogsLevel;
  pending: PendingResponse | null;
}

class ActionQueue {
  private tail: Promise<void> | null = null;

  async run<T>(task: () => Promise<T>): Promise<T> {
    const previous = this.tail;
    const { promise, resolve } = Promise.withResolvers<void>();
    this.tail = promise;
    if (previous !== null) {
      await previous;
    }
    try {
      return await task();
    } finally {
      if (this.tail === promise) {
        this.tail = null;
      }
      resolve();
    }
  }
}

const resolveIframeUrl = (
  network: Network,
  useLocalEmbedIframe: boolean,
  iframeUrl?: string
): string => {
  if (iframeUrl !== undefined) {
    return iframeUrl;
  }
  if (useLocalEmbedIframe) {
    return LOCAL_IFRAME_URL;
  }
  return network === "ghostnet" ? GHOSTNET_IFRAME_URL : MAINNET_IFRAME_URL;
};

const logMessage = (level: LogsLevel, severity: Exclude<LogsLevel, "none">, message: string) => {
  if (level === "none") {
    return;
  }
  if (severity === "error") {
    console.error(message);
  } else if (severity === "warn" && (level === "warn" || level === "info")) {
    console.warn(message);
  } else if (severity === "info" && level === "info") {
    console.info(message);
  }
};

const waitForResponse = async (
  session: EmbedSession,
  expectedType: ResponseType,
  options: {
    timeoutMs?: number;
    failureTypes?: readonly ResponseType[];
  } = {}
): Promise<SuccessResponseMessage> =>
  new Promise<SuccessResponseMessage>((resolve, reject) => {
    const waitMs = options.timeoutMs ?? session.timeoutMs;
    const timer = setTimeout(() => {
      if (session.pending?.timer === timer) {
        session.pending = null;
        session.iframe.hide();
        reject(new Error(`Wait for ${expectedType} has timed out`));
      }
    }, waitMs);

    session.pending = {
      expectedType,
      failureTypes: options.failureTypes ?? [],
      timer,
      resolve,
      reject,
    };
  });

const teardownSession = (session: EmbedSession, reason?: Error): void => {
  const pending = session.pending;
  if (pending !== null) {
    clearTimeout(pending.timer);
    session.pending = null;
    if (reason !== undefined) {
      pending.reject(reason);
    }
  }
  session.abortController.abort();
  session.iframe.destroy();
};

export class MaroniEmbed {
  private readonly hostWindow?: Window | undefined;
  private session: EmbedSession | null = null;
  private userData: UserData | null = null;

  constructor(hostWindow?: Window) {
    this.hostWindow = hostWindow;
  }

  get isInitialized(): boolean {
    return this.session?.iframe.isInitialized ?? false;
  }

  get isLoggedIn(): boolean {
    return this.userData !== null;
  }

  get user(): UserData | null {
    return this.userData;
  }

  async init(
    {
      network,
      iframeParent,
      iframeUrl,
      logsLevel = "none",
      useLocalEmbedIframe = false,
      theme,
      loginOptions,
      timeoutMs,
    }: MaroniEmbedConfig = { network: "ghostnet" }
  ): Promise<void> {
    if (this.session !== null) {
      throw new Error("Maroni Embed is already initialized.");
    }
    if (useLocalEmbedIframe && network !== "ghostnet") {
      throw new Error("Local iframe is only available for ghostnet network.");
    }
    if (loginOptions?.length === 0) {
      throw new Error("Login options must include at least one login type value.");
    }

    const targetWindow = this.hostWindow ?? globalThis.window;
    const parentElement = iframeParent ?? targetWindow.document.body;
    const resolvedUrl = resolveIframeUrl(network, useLocalEmbedIframe, iframeUrl);

    const session: EmbedSession = {
      iframe: new MaroniIframe(),
      abortController: new AbortController(),
      queue: new ActionQueue(),
      timeoutMs: timeoutMs ?? DEFAULT_TIMEOUT_MS,
      interactiveTimeoutMs: timeoutMs ?? DEFAULT_INTERACTIVE_TIMEOUT_MS,
      logsLevel,
      pending: null,
    };

    const onMessage = (event: MessageEvent<unknown>) => {
      if (event.origin !== session.iframe.targetOrigin) {
        return;
      }
      if (event.source !== session.iframe.contentWindow) {
        return;
      }
      const response = parseResponseMessage(event.data);
      if (response === null) {
        logMessage(session.logsLevel, "warn", "Ignored malformed message from Maroni iframe.");
        return;
      }
      const pending = session.pending;
      if (pending === null) {
        return;
      }
      const failed = isFailedResponse(response);
      const matches =
        response.type === pending.expectedType ||
        (failed && pending.failureTypes.includes(response.type));
      if (!matches) {
        return;
      }
      clearTimeout(pending.timer);
      session.pending = null;
      session.iframe.hide();

      logMessage(session.logsLevel, "info", `Processed ${response.type} from Maroni iframe.`);

      if (failed) {
        const detail =
          response.errorMessage !== undefined && response.errorMessage.length > 0
            ? `${response.error}: ${response.errorMessage}`
            : response.error;
        pending.reject(new Error(detail));
        return;
      }
      pending.resolve(response);
    };

    this.session = session;
    targetWindow.addEventListener("message", onMessage, {
      signal: session.abortController.signal,
    });

    try {
      await session.queue.run(async () => {
        const initPromise = waitForResponse(session, "init_complete");
        session.iframe.init(parentElement, resolvedUrl);
        const initResponse = await initPromise;
        if (initResponse.type !== "init_complete") {
          throw new Error(`Unexpected response type: ${initResponse.type}`);
        }
        if (
          initResponse.userData !== undefined &&
          (loginOptions === undefined || loginOptions.includes(initResponse.userData.typeOfLogin))
        ) {
          this.userData = initResponse.userData;
        }

        const configPromise = waitForResponse(session, "config_response");
        session.iframe.postRequest({
          type: "config_request",
          config: {
            network,
            logsLevel,
            ...(theme !== undefined ? { theme } : {}),
            ...(loginOptions !== undefined ? { loginOptions } : {}),
          },
        });
        const configResponse = await configPromise;
        if (configResponse.type !== "config_response") {
          throw new Error(`Unexpected response type: ${configResponse.type}`);
        }
      });
    } catch (error) {
      if (this.session === session) {
        this.session = null;
        this.userData = null;
        teardownSession(session);
      }
      throw error;
    }
  }

  destroy(): void {
    const session = this.session;
    if (session === null) {
      throw new Error("Maroni Embed is not initialized.");
    }
    this.session = null;
    this.userData = null;
    teardownSession(session, new Error("Maroni Embed was destroyed."));
  }

  async login(): Promise<UserData> {
    const session = this.requireInitialized();
    if (this.isLoggedIn) {
      throw new Error("Maroni Embed is already logged in.");
    }
    return session.queue.run(async () => {
      this.assertSessionActive(session);
      if (this.isLoggedIn) {
        throw new Error("Maroni Embed is already logged in.");
      }
      const responsePromise = waitForResponse(session, "login_response", {
        timeoutMs: session.interactiveTimeoutMs,
      });
      session.iframe.postRequest({ type: "login_request" });
      session.iframe.show();
      const response = await responsePromise;
      if (response.type !== "login_response") {
        throw new Error(`Unexpected response type: ${response.type}`);
      }
      const { type: _type, ...userData } = response;
      this.userData = userData;
      return userData;
    });
  }

  async logout(): Promise<void> {
    const session = this.requireLoggedIn();
    await session.queue.run(async () => {
      this.assertSessionActive(session);
      if (!this.isLoggedIn) {
        throw new Error("Maroni Embed is already logged out.");
      }
      const responsePromise = waitForResponse(session, "logout_response");
      session.iframe.postRequest({ type: "logout_request" });
      const response = await responsePromise;
      if (response.type !== "logout_response") {
        throw new Error(`Unexpected response type: ${response.type}`);
      }
      this.userData = null;
    });
  }

  async send(operations: PartialTezosOperation[]): Promise<string> {
    const session = this.requireLoggedIn();
    return session.queue.run(async () => {
      this.assertSessionActive(session);
      if (!this.isLoggedIn) {
        throw new Error("Maroni Embed is not logged in.");
      }
      const computationPromise = waitForResponse(session, "computation_completed_response", {
        failureTypes: ["operation_response"],
      });
      session.iframe.postRequest({ type: "operation_request", operations });
      const computationResponse = await computationPromise;
      if (computationResponse.type !== "computation_completed_response") {
        throw new Error(`Unexpected response type: ${computationResponse.type}`);
      }
      this.assertSessionActive(session);
      const operationPromise = waitForResponse(session, "operation_response", {
        timeoutMs: session.interactiveTimeoutMs,
      });
      session.iframe.show();
      const operationResponse = await operationPromise;
      if (operationResponse.type !== "operation_response") {
        throw new Error(`Unexpected response type: ${operationResponse.type}`);
      }
      return operationResponse.opHash;
    });
  }

  async sign(signingType: SigningType, payload: string): Promise<SignResponse> {
    const session = this.requireLoggedIn();
    return session.queue.run(async () => {
      this.assertSessionActive(session);
      if (!this.isLoggedIn) {
        throw new Error("Maroni Embed is not logged in.");
      }
      const responsePromise = waitForResponse(session, "sign_response", {
        timeoutMs: session.interactiveTimeoutMs,
      });
      session.iframe.postRequest({ type: "sign_request", signingType, payload });
      session.iframe.show();
      const response = await responsePromise;
      if (response.type !== "sign_response") {
        throw new Error(`Unexpected response type: ${response.type}`);
      }
      return response;
    });
  }

  private requireInitialized(): EmbedSession {
    if (this.session === null) {
      throw new Error("Maroni Embed is not initialized.");
    }
    return this.session;
  }

  private requireLoggedIn(): EmbedSession {
    const session = this.requireInitialized();
    if (!this.isLoggedIn) {
      throw new Error("Maroni Embed is not logged in.");
    }
    return session;
  }

  private assertSessionActive(session: EmbedSession): void {
    if (this.session !== session) {
      throw new Error("Maroni Embed is not initialized.");
    }
  }
}
