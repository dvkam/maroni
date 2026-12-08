// Run against a served production build with the same Chromium Headless Shell and idle duration before and after.
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    url: { type: "string", default: "http://127.0.0.1:4173/" },
    "idle-ms": { type: "string", default: "120000" },
    chrome: { type: "string" },
    help: { type: "boolean" },
  },
});
if (values.help) {
  console.log(`node apps/web/scripts/measure-wire.mjs [--url URL] [--idle-ms 120000] [--chrome PATH]
Serve a production build first. Set PLAYWRIGHT_MODULE to a Playwright module path if
Playwright isn't installed in the workspace; otherwise uses the playwright package.
Runs cold Chromium, imports a deterministic unfunded test wallet, then idles on Tokens.
Socket totals include TLS but not packet headers, retransmissions, or system DNS.
CDP endpoint bytes are estimates: uploads use logical header size, downloads use
Chromium transfer size, and WebSocket data counts payloads before framing/compression.`);
  process.exit(0);
}
const url = new URL(values.url);
const idleMs = Number(values["idle-ms"]);
if (!/^https?:$/.test(url.protocol) || !Number.isSafeInteger(idleMs) || idleMs < 0) {
  throw new Error("Expected an HTTP(S) URL and a nonnegative integer --idle-ms");
}

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const { entropyToMnemonic } = await import("bip39");
const seed = entropyToMnemonic(
  createHash("sha256").update("Umami wire benchmark unfunded fixture v1").digest().subarray(0, 16)
);
const directory = await mkdtemp(join(tmpdir(), "maroni-wire-"));
const netLogPath = join(directory, "netlog.json");

const endpoint = value => {
  const { host, pathname, protocol } = new URL(value);
  if (!/^(https?|wss?):$/.test(protocol)) return undefined;
  return `${host}${pathname}`
    .replace(/\b(?:tz[1-5]|KT1)[1-9A-HJ-NP-Za-km-z]{33}\b/g, ":address")
    .replace(/\bB[1-9A-HJ-NP-Za-km-z]{50}\b/g, ":block");
};

function http1Upload({ method, url, headers }, postData = "") {
  const { pathname, search, host } = new URL(url);
  const fields = Object.entries(headers);
  if (!fields.some(([key]) => key.toLowerCase() === "host")) fields.push(["Host", host]);
  const lines = fields.flatMap(([key, value]) =>
    value.split("\n").map(line => `${key}: ${line}\r\n`)
  );
  return (
    Buffer.byteLength(`${method} ${pathname}${search} HTTP/1.1\r\n${lines.join("")}\r\n`) +
    Buffer.byteLength(postData)
  );
}

async function monitor(context, page) {
  const cdp = await context.newCDPSession(page);
  const completed = [];
  const active = new Map();
  const socket = new Map();
  const requestDetails = new Map();
  let phase = "load";

  cdp.on("Network.requestWillBeSent", event => {
    const { requestId, request, redirectResponse, type } = event;
    const name = endpoint(request.url);
    if (!name) return;
    const previous = active.get(requestId);
    if (previous && redirectResponse) {
      previous.down = redirectResponse.encodedDataLength;
      previous.status = redirectResponse.status;
      completed.push(previous);
    }
    const row = { phase, endpoint: name, method: request.method, type, up: 0, down: 0 };
    const post = request.postDataEntries?.map(entry => entry.bytes).filter(Boolean);
    const body = post?.length
      ? Buffer.concat(post.map(bytes => Buffer.from(bytes, "base64")))
      : request.postData;
    const { headers, method, url } = request;
    const requestInfo = { row, request: { headers, method, url }, body };
    row.up = http1Upload(requestInfo.request, body);
    const details = requestDetails.get(requestId) ?? { requests: [], headers: [] };
    if (!requestDetails.has(requestId)) requestDetails.set(requestId, details);
    details.requests.push(requestInfo);
    active.set(requestId, row);
  });
  cdp.on("Network.requestWillBeSentExtraInfo", ({ requestId, headers }) => {
    const details = requestDetails.get(requestId) ?? { requests: [], headers: [] };
    if (!requestDetails.has(requestId)) requestDetails.set(requestId, details);
    details.headers.push(headers);
  });
  cdp.on("Network.requestServedFromCache", ({ requestId }) => {
    const row = active.get(requestId);
    if (row) row.cached = true;
  });
  cdp.on("Network.responseReceived", ({ requestId, response, type }) => {
    const row = active.get(requestId);
    if (!row) return;
    row.status = response.status;
    row.type = type;
    row.cached ||= response.fromDiskCache || response.fromServiceWorker;
    row.encoding = Object.entries(response.headers).find(
      ([key]) => key.toLowerCase() === "content-encoding"
    )?.[1];
    row.down = response.encodedDataLength;
  });
  cdp.on("Network.dataReceived", ({ requestId, encodedDataLength }) => {
    const row = active.get(requestId);
    if (row) row.down += Math.max(0, encodedDataLength);
  });
  const finish = ({ requestId, encodedDataLength, errorText }) => {
    const row = active.get(requestId);
    if (!row) return;
    if (encodedDataLength !== undefined) row.down = encodedDataLength;
    if (errorText) row.error = errorText;
    completed.push(row);
    active.delete(requestId);
  };
  cdp.on("Network.loadingFinished", finish);
  cdp.on("Network.loadingFailed", finish);
  cdp.on("Network.webSocketCreated", ({ requestId, url }) => {
    const name = endpoint(url);
    if (name) socket.set(requestId, { name, url });
  });
  cdp.on("Network.webSocketWillSendHandshakeRequest", ({ requestId, request }) => {
    const connection = socket.get(requestId);
    if (!connection) return;
    completed.push({
      phase,
      endpoint: connection.name,
      method: "GET",
      type: "WebSocketHandshake",
      down: 0,
      up: http1Upload({ ...request, method: "GET", url: connection.url }),
    });
  });
  cdp.on("Network.webSocketHandshakeResponseReceived", ({ requestId, response }) => {
    const name = socket.get(requestId)?.name;
    if (!name) return;
    const text =
      response.headersText ??
      Object.entries(response.headers)
        .map(([key, value]) => `${key}: ${value}\r\n`)
        .join("");
    completed.push({
      phase,
      endpoint: name,
      method: "GET",
      type: "WebSocketHandshakeResponse",
      status: response.status,
      up: 0,
      down: Buffer.byteLength(text),
    });
  });
  for (const [event, direction] of [
    ["Sent", "up"],
    ["Received", "down"],
  ]) {
    cdp.on(`Network.webSocketFrame${event}`, ({ requestId, response }) => {
      const name = socket.get(requestId)?.name;
      if (!name) return;
      const bytes = Buffer.byteLength(
        response.payloadData,
        response.opcode === 1 ? "utf8" : "base64"
      );
      completed.push({
        phase,
        endpoint: name,
        type: "WebSocketFrame",
        up: 0,
        down: 0,
        [direction]: bytes,
      });
    });
  }
  await cdp.send("Network.enable", { maxPostDataSize: 65536 });
  return {
    setPhase: value => {
      phase = value;
    },
    async stop() {
      await cdp.detach();
      for (const { requests, headers } of requestDetails.values()) {
        // If Chrome omitted ExtraInfo for any redirect hop, their order is ambiguous.
        if (requests.length !== headers.length) continue;
        for (const [index, request] of requests.entries()) {
          request.row.up = http1Upload(
            { ...request.request, headers: headers[index] },
            request.body
          );
        }
      }
      return [...completed, ...[...active.values()].map(row => ({ ...row, pending: true }))].map(
        row => (row.cached ? { ...row, up: 0, down: 0 } : row)
      );
    },
  };
}

function aggregate(rows, field) {
  const groups = new Map();
  for (const row of rows) {
    const key = row[field];
    const group = groups.get(key) ?? {
      [field]: key,
      up: 0,
      down: 0,
      total: 0,
      events: 0,
      failed: 0,
      pending: 0,
      encodings: new Set(),
    };
    group.up += row.up;
    group.down += row.down;
    group.total += row.up + row.down;
    group.events++;
    group.failed += Number(Boolean(row.error || row.status >= 400));
    group.pending += Number(Boolean(row.pending));
    if (row.encoding) group.encodings.add(row.encoding);
    groups.set(key, group);
  }
  return [...groups.values()]
    .sort((a, b) => b.total - a.total)
    .map(({ encodings, ...group }) => ({ ...group, encodings: [...encodings] }));
}

function socketTotals(log) {
  const counters = [
    ["SOCKET_BYTES_SENT", "up"],
    ["SOCKET_BYTES_RECEIVED", "down"],
    ["UDP_BYTES_SENT", "up"],
    ["UDP_BYTES_RECEIVED", "down"],
  ];
  const columns = new Map(
    counters.map(([name, direction]) => [log.constants.logEventTypes[name], direction])
  );
  const totals = { up: 0, down: 0 };
  for (const { type, params } of log.events) {
    const direction = columns.get(type);
    if (direction && Number.isFinite(params?.byte_count)) totals[direction] += params.byte_count;
  }
  return { ...totals, total: totals.up + totals.down };
}

let browser;
let scenarioStep = "launch";
try {
  browser = await chromium.launch({
    executablePath: values.chrome,
    args: [`--log-net-log=${netLogPath}`, "--disable-quic"],
  });
  const context = await browser.newContext({
    viewport: { width: 1366, height: 900 },
    locale: "en-US",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const network = await monitor(context, page);
  const browserVersion = browser.version();
  const button = name => page.getByRole("button", { name, exact: true });

  scenarioStep = "open welcome screen";
  await page.goto(url.href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Welcome to Maroni", exact: true }).waitFor();
  await delay(5000);

  scenarioStep = "open seed import";
  network.setPhase("onboard");
  await button("I already have a wallet").click();
  await button("24 word seed phrase").click();
  await button("12").click();
  await page.getByText("Click to proceed", { exact: true }).click();

  scenarioStep = "fill seed import";
  for (const [index, word] of seed.split(" ").entries()) {
    await page.getByPlaceholder(`word #${index + 1}`, { exact: true }).fill(word);
  }
  await button("Next").click();

  scenarioStep = "submit wallet import";
  await page.locator('input[name="password"]').fill("Benchmark-Only!86");
  await page.locator('input[name="passwordConfirmation"]').fill("Benchmark-Only!86");
  await button("Import wallet").click();
  await page.getByTestId("signed-in-layout").waitFor();
  await page.waitForURL("**/tokens");

  scenarioStep = "dismiss the browser security warning";
  const warning = page
    .getByRole("dialog")
    .filter({ hasText: "Browser extension security tips" })
    .last();
  await delay(2000);
  for (let attempt = 0; await warning.isVisible(); attempt++) {
    if (attempt === 4) throw new Error("The browser security warning did not close");
    const next = warning.getByRole("button", { name: "Continue", exact: true });
    if (!(await next.isEnabled())) {
      await warning.getByText("I understand and accept the risks.", { exact: true }).click();
    }
    await next.click();
    await warning.waitFor({ state: "hidden", timeout: 1000 }).catch(error => {
      if (error.name !== "TimeoutError") throw error;
    });
  }

  scenarioStep = "measure idle dashboard";
  network.setPhase("idle");
  await delay(idleMs);
  const rows = await network.stop();
  await browser.close();
  browser = undefined;
  const transport = socketTotals(JSON.parse(await readFile(netLogPath, "utf8")));
  const endpointEstimates = {
    byHost: aggregate(
      rows.map(row => ({ ...row, host: row.endpoint.split("/")[0] })),
      "host"
    ),
    byEndpoint: aggregate(rows, "endpoint"),
    byPhase: aggregate(rows, "phase"),
    byType: aggregate(rows, "type"),
  };
  console.log(
    JSON.stringify(
      { browser: browserVersion, origin: url.origin, idleMs, transport, endpointEstimates },
      null,
      2
    )
  );
} catch (error) {
  if (scenarioStep === "fill seed import" || scenarioStep === "submit wallet import") {
    throw new Error(`Maroni benchmark failed: ${scenarioStep}`);
  }
  throw new Error(`Maroni benchmark failed: ${scenarioStep}`, { cause: error });
} finally {
  try {
    await browser?.close();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
