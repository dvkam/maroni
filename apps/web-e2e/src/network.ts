import { type BrowserContext, type Request, type Route } from "@playwright/test";

/** What the suite sends back for one request, and the name of the fixture it comes from. */
export type Answer = {
  fixture: string;
  status?: number;
  body: string;
  contentType?: string;
  headers?: Record<string, string>;
};

/** Answers the requests to one host that the suite knows, and nothing else. */
export type Responder = (url: URL, request: Request) => Answer | undefined;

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
  readonly #responders: ReadonlyMap<string, Responder>;
  readonly #answered: { request: string; fixture: string }[] = [];
  readonly #refused: string[] = [];
  readonly #pageErrors: string[] = [];

  constructor(appOrigin: string, responders: ReadonlyMap<string, Responder>) {
    this.#appOrigin = appOrigin;
    this.#responders = responders;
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
    const responder = url.protocol === "https:" ? this.#responders.get(url.host) : undefined;
    if (responder !== undefined && request.method() === "OPTIONS") {
      // Chromium sends a CORS preflight before a request with headers that are not
      // CORS-safelisted. Playwright answers preflights itself while routes are installed, so
      // this is only reached if that changes.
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
    const answer = responder?.(url, request);
    if (answer === undefined) {
      this.#refused.push(describe(request));
      await route.abort("blockedbyclient");
      return;
    }
    this.#answered.push({ request: describe(request), fixture: answer.fixture });
    await route.fulfill({
      status: answer.status ?? 200,
      body: answer.body,
      ...(answer.contentType !== undefined ? { contentType: answer.contentType } : {}),
      headers: { ...answer.headers, ...corsHeaders(answer) },
    });
  };

  /** Every request the suite answered, in order, with the fixture that answered it. */
  answered() {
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
