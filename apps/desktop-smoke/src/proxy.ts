import { type IncomingMessage, type Server, type ServerResponse, createServer } from "node:http";
import { type Duplex } from "node:stream";

/**
 * An HTTP proxy on the loopback interface that forwards nothing. The app is started with it as
 * its only proxy (see launchDesktopApp), so every HTTP, HTTPS and WebSocket connection of every
 * Electron session, the page's and the updater's alike, ends here: it is recorded and refused.
 */
export class RefusingProxy {
  readonly #server: Server;
  readonly #attempts: string[] = [];

  private constructor(server: Server) {
    this.#server = server;
    // HTTPS and WebSocket connections ask for a tunnel first.
    server.on("connect", (request: IncomingMessage, socket: Duplex) => {
      this.#attempts.push(`CONNECT ${request.url ?? ""}`);
      socket.on("error", () => {});
      socket.end("HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
    });
    // Plain HTTP requests name the whole URL.
    server.on("request", (request: IncomingMessage, response: ServerResponse) => {
      this.#attempts.push(`${request.method ?? "?"} ${request.url ?? ""}`);
      response.writeHead(403, { Connection: "close" });
      response.end();
    });
    server.on("upgrade", (request: IncomingMessage, socket: Duplex) => {
      this.#attempts.push(`UPGRADE ${request.url ?? ""}`);
      socket.destroy();
    });
    server.on("clientError", (_error: Error, socket: Duplex) => {
      socket.destroy();
    });
  }

  static async start(): Promise<RefusingProxy> {
    const server = createServer();
    const proxy = new RefusingProxy(server);
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => {
        resolve();
      });
    });
    return proxy;
  }

  /** The value for Chromium's --proxy-server switch. */
  get url(): string {
    const address = this.#server.address();
    if (address === null || typeof address === "string") {
      throw new Error("The refusing proxy is not listening on a TCP port");
    }
    return `http://${address.address}:${address.port}`;
  }

  /** Every connection the app tried to make, in order, as `CONNECT host:port` or `METHOD url`. */
  attempts(): string[] {
    return [...this.#attempts];
  }

  async close(): Promise<void> {
    this.#server.closeAllConnections();
    await new Promise<void>(resolve => {
      this.#server.close(() => {
        resolve();
      });
    });
  }
}
