import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const projects = new Map();

function cucumberExprToRegex(expr) {
  const escaped = expr
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\\\{string\\\}/g, "(?:\"(?:\\\\.|[^\"\\\\])*\"|'(?:\\\\.|[^'\\\\])*')")
    .replace(/\\\{int\\\}/g, "-?\\d+")
    .replace(/\\\{float\\\}/g, "-?\\d+(?:\\.\\d+)?")
    .replace(/\\\{word\\\}/g, "\\S+")
    .replace(/\\\(\\s\?([^)]+)\\\)/g, "(?:$1)?");
  return new RegExp(`^${escaped}$`);
}

function stripJsComments(src) {
  // Preserve double/single/template strings and regex literals while stripping // and /* */ comments
  return src.replace(
    /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,
    match => (match.startsWith("//") || match.startsWith("/*") ? "" : match)
  );
}

function loadStepMatchers(stepsDir) {
  const matchers = [];
  let files;
  try {
    files = readdirSync(stepsDir).filter(f => f.endsWith(".ts"));
  } catch {
    return matchers;
  }

  for (const file of files) {
    const src = stripJsComments(readFileSync(join(stepsDir, file), "utf8"));
    const callRe =
      /\b(?:Given|When|Then)\(\s*(?:"([^"]+)"|'([^']+)'|\/((?:\\\/|[^/])+)\/([gimsuy]*))/g;
    let m;
    while ((m = callRe.exec(src)) !== null) {
      if (m[1] !== undefined || m[2] !== undefined) {
        const pattern = m[1] ?? m[2];
        matchers.push({ pattern, regex: cucumberExprToRegex(pattern), file });
      } else if (m[3] !== undefined) {
        matchers.push({
          pattern: `/${m[3]}/${m[4] || ""}`,
          regex: new RegExp(m[3], m[4] || ""),
          file,
        });
      }
    }
  }
  return matchers;
}

function transformFeature(content, matchers) {
  const lines = content.split(/\r?\n/);
  const diagnostics = [];
  const steps = [];
  let featureName = "";
  let offset = 0;

  for (const line of lines) {
    const featMatch = /^\s*Feature:\s*(.+?)\s*$/.exec(line);
    if (featMatch) {
      featureName = featMatch[1];
    }

    const stepMatch = /^(\s*)(Given|When|Then|And|But)\s+(.+?)\s*$/.exec(line);
    if (stepMatch) {
      const [, indent, keyword, stepText] = stepMatch;
      const stepStart = offset + indent.length + keyword.length + 1;
      steps.push({ keyword, text: stepText });

      if (matchers.length > 0 && !matchers.some(m => m.regex.test(stepText))) {
        diagnostics.push({
          code: 1001,
          start: stepStart,
          length: stepText.length,
          messageText: `Unknown Gherkin step: "${stepText}" has no matching definition in apps/desktop-e2e/src/steps/`,
        });
      }
    }

    offset += line.length + 1;
  }

  const text = [
    `export const featureName = ${JSON.stringify(featureName)} as const;`,
    `export const steps = ${JSON.stringify(steps, null, 2)} as const;`,
    `export type FeatureStep = (typeof steps)[number]["text"];`,
    "",
  ].join("\n");

  return {
    text,
    extension: ".ts",
    diagnostics,
  };
}

function sendMessage(msg) {
  const json = JSON.stringify(msg);
  const byteLen = Buffer.byteLength(json, "utf8");
  process.stdout.write(`Content-Length: ${byteLen}\r\n\r\n${json}`);
}

function handleRequest(req) {
  const { id, method, params } = req;

  if (method === "initialize") {
    sendMessage({
      jsonrpc: "2.0",
      id,
      result: {
        positionEncoding: "utf-16",
        diagnosticSource: "umami-gherkin",
      },
    });
    return;
  }

  if (method === "openProject") {
    const configDir = params.configFileName ? dirname(params.configFileName) : process.cwd();
    const stepsRel = params.options?.stepsDir ?? "../../apps/desktop-e2e/src/steps";
    const stepsDir = resolve(configDir, stepsRel);
    projects.set(params.projectHandle, { matchers: loadStepMatchers(stepsDir) });
    sendMessage({ jsonrpc: "2.0", id, result: {} });
    return;
  }

  if (method === "closeProject") {
    projects.delete(params.projectHandle);
    sendMessage({ jsonrpc: "2.0", id, result: null });
    return;
  }

  if (method === "transform") {
    const project = projects.get(params.projectHandle) ?? { matchers: [] };
    const result = transformFeature(params.content, project.matchers);
    sendMessage({ jsonrpc: "2.0", id, result });
    return;
  }

  if (id !== undefined) {
    sendMessage({
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  }
}

let buffer = Buffer.alloc(0);
process.stdin.on("data", chunk => {
  buffer = Buffer.concat([buffer, chunk]);
  while (true) {
    const headerEnd = buffer.indexOf("\r\n\r\n");
    if (headerEnd === -1) break;
    const header = buffer.subarray(0, headerEnd).toString("ascii");
    const lenMatch = /Content-Length:\s*(\d+)/i.exec(header);
    if (!lenMatch) {
      buffer = buffer.subarray(headerEnd + 4);
      continue;
    }
    const contentLength = Number(lenMatch[1]);
    const totalLen = headerEnd + 4 + contentLength;
    if (buffer.length < totalLen) break;
    const body = buffer.subarray(headerEnd + 4, totalLen).toString("utf8");
    buffer = buffer.subarray(totalLen);
    handleRequest(JSON.parse(body));
  }
});
