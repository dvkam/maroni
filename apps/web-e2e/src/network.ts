import { type BrowserContext, type Request, type Route } from "@playwright/test";

/** What the suite sends back for one request, and the name of the fixture it comes from. */
export type Answer = {
  fixture: string;
  status?: number;
  /** Text, or the bytes of an image. */
  body: string | Buffer;
  contentType?: string;
  headers?: Record<string, string>;
  /** Holds the answer back until this settles, as a slow server would. */
  waitFor?: Promise<unknown>;
};

/**
 * Answers the requests to one host that the suite knows, and nothing else. `body` is what the
 * request sent, such as the operation in a simulation or the signed bytes of an injection.
 */
export type Responder = (
  url: URL,
  request: Request,
  body: string | undefined
) => Answer | undefined;

/** A request the suite answered, with the fixture that answered it and the body it sent. */
export type AnsweredRequest = { request: string; fixture: string; body?: string };

export const json = (fixture: string, body: unknown, headers?: Record<string, string>): Answer => ({
  fixture,
  body: JSON.stringify(body),
  contentType: "application/json; charset=utf-8",
  ...(headers !== undefined ? { headers } : {}),
});

// The page runs on another origin than the APIs it calls, so an answer is only readable with
// these headers. TzKT sends the same, and exposes the headers the app reads, such as Tzkt-Level.
const corsHeaders = (answer: Answer): Record<string, string> => {
  const exposed = Object.keys(answer.headers ?? {});
  return {
    "Access-Control-Allow-Origin": "*",
    ...(exposed.length > 0 ? { "Access-Control-Expose-Headers": exposed.join(", ") } : {}),
  };
};

const describe = (request: Request) => `${request.method()} ${request.url()}`;

/**
 * Lets the app talk to its own origin and to nothing else. Requests to the hosts in `responders`
 * get the suite's answers; every other request, including one to a known host that no fixture
 * answers, and every WebSocket, is refused and recorded. `verify` throws when anything was
 * refused or a page threw an uncaught error, so a new request the app makes turns a test red
 * instead of silently going out to the network.
 */
export class NetworkGuard {
  readonly #appOrigin: string;
  readonly #defaults: ReadonlyMap<string, Responder>;
  // Answers a test added, newest first, per host.
  readonly #added = new Map<string, Responder[]>();
  readonly #answered: AnsweredRequest[] = [];
  readonly #refused: string[] = [];
  readonly #pageErrors: string[] = [];

  constructor(appOrigin: string, responders: ReadonlyMap<string, Responder>) {
    this.#appOrigin = appOrigin;
    this.#defaults = responders;
  }

  /**
   * Adds answers for one host for the rest of the test: they are asked before the answers added
   * earlier and before the suite's defaults, which still answer what they leave out. A request
   * that none of them answers is refused as before.
   */
  answer(host: string, responder: Responder) {
    this.#added.set(host, [responder, ...(this.#added.get(host) ?? [])]);
  }

  #answerFor(url: URL, request: Request, body: string | undefined): Answer | undefined {
    const responders = [...(this.#added.get(url.host) ?? []), this.#defaults.get(url.host)];
    for (const responder of responders) {
      const answer = responder?.(url, request, body);
      if (answer !== undefined) {
        return answer;
      }
    }
    return undefined;
  }

  #knows(host: string) {
    return this.#defaults.has(host) || this.#added.has(host);
  }

  async install(context: BrowserContext) {
    // Routes on the context cover every page of it, including pages a test opens later.
    await context.route(url => url.origin !== this.#appOrigin, this.#handle);
    await context.routeWebSocket(/.*/, async socket => {
      this.#refused.push(`WebSocket ${socket.url()}`);
      await socket.close({ code: 1008, reason: "Not answered by the test suite" });
    });
    context.on("weberror", error => {
      this.#pageErrors.push(error.error().stack ?? error.error().message);
    });
  }

  readonly #handle = async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    const isKnownHost = url.protocol === "https:" && this.#knows(url.host);
    if (isKnownHost && request.method() === "OPTIONS") {
      // Chromium sends a CORS preflight before a request with a header that is not
      // CORS-safelisted, such as the JSON content type of every Taquito RPC request. While
      // routes are installed, Playwright's Chromium network manager answers preflights itself
      // (204, allowing the method and headers asked for), so they never reach this handler; the
      // network-guard spec checks that. Should that change, the preflight shows up here.
      this.#answered.push({ request: describe(request), fixture: "CORS preflight" });
      await route.fulfill({
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, POST",
          "Access-Control-Allow-Headers": request.headers()["access-control-request-headers"] ?? "",
          "Access-Control-Max-Age": "600",
        },
      });
      return;
    }
    const body = request.postData() ?? undefined;
    const answer = isKnownHost ? this.#answerFor(url, request, body) : undefined;
    if (answer === undefined) {
      this.#refused.push(describe(request));
      await route.abort("blockedbyclient");
      return;
    }
    this.#answered.push({
      request: describe(request),
      fixture: answer.fixture,
      ...(body !== undefined ? { body } : {}),
    });
    await answer.waitFor;
    await route.fulfill({
      status: answer.status ?? 200,
      body: answer.body,
      ...(answer.contentType !== undefined ? { contentType: answer.contentType } : {}),
      headers: { ...answer.headers, ...corsHeaders(answer) },
    });
  };

  /** Every request the suite answered, in order, with the fixture that answered it. */
  answered(): AnsweredRequest[] {
    return [...this.#answered];
  }

  /** Every request and WebSocket that was refused, in order. */
  refused() {
    return [...this.#refused];
  }

  verify() {
    const problems = [
      ...this.#refused.map(request => `not answered by the suite: ${request}`),
      ...this.#pageErrors.map(error => `uncaught error in the page: ${error}`),
    ];
    if (problems.length > 0) {
      throw new Error(`The page did what the suite does not allow:\n${problems.join("\n")}`);
    }
  }
}
