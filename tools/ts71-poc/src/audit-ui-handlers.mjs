import { readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { performance } from "node:perf_hooks";

import { ScriptTarget, SyntaxKind } from "typescript/ast";
import { createFileSystemLayer, createFileSystemWithLib } from "typescript/fs";
import { API } from "typescript/sync";

const HANDLER_PROPS = new Set(["onClick", "onChange", "onKeyDown", "onKeyUp", "onSubmit"]);

function collectTsxFiles(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      collectTsxFiles(full, out);
    } else if (
      entry.endsWith(".tsx") &&
      !entry.endsWith(".test.tsx") &&
      !entry.endsWith(".stories.tsx")
    ) {
      out.push(full);
    }
  }
  return out;
}

function walk(node, visit) {
  visit(node);
  node.forEachChild(child => walk(child, visit));
}

const repoRoot = resolve(import.meta.dirname, "../../..");
const targetDirs = [join(repoRoot, "apps/web/src"), join(repoRoot, "apps/desktop/src")];

const files = targetDirs.flatMap(d => collectTsxFiles(d));
const t0 = performance.now();

const api = new API();
const program = api.createProgram(files, {
  noEmit: true,
  jsx: 4, // ReactJSX
  target: ScriptTarget.ES2022,
  skipLibCheck: true,
});

try {
  const countsByProp = new Map();
  const countsByFile = new Map();
  let totalHandlers = 0;

  for (const file of files) {
    const sf = program.getSourceFile(file);
    if (!sf) continue;
    let fileCount = 0;

    walk(sf, node => {
      if (node.kind === SyntaxKind.JsxAttribute && node.name && HANDLER_PROPS.has(node.name.text)) {
        const propName = node.name.text;
        countsByProp.set(propName, (countsByProp.get(propName) ?? 0) + 1);
        fileCount += 1;
        totalHandlers += 1;
      }
    });

    if (fileCount > 0) {
      countsByFile.set(relative(repoRoot, file), fileCount);
    }
  }

  const elapsedMs = (performance.now() - t0).toFixed(1);
  console.log(`Parsed ${files.length} TSX files via typescript/sync (TS 7.1 RC) in ${elapsedMs}ms`);
  console.log(
    `Total interactive JSX handlers found: ${totalHandlers} across ${countsByFile.size} files`
  );
  for (const [prop, count] of [...countsByProp.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${prop}: ${count}`);
  }
  console.log("Top 10 files by handler count:");
  for (const [file, count] of [...countsByFile.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)) {
    console.log(`  ${count}  ${file}`);
  }

  // Demonstrate TS 7.1 snapshot + layered virtual filesystem (in-memory edit check without touching disk)
  const virtualFile = resolve(import.meta.dirname, "virtual-check.ts");
  const before = api.createSnapshot({
    fileSystem: createFileSystemWithLib([[virtualFile, 'export const mutez: bigint = "100";']]),
    createPrograms: [
      {
        rootFiles: [virtualFile],
        compilerOptions: { strict: true, noEmit: true, target: ScriptTarget.ES2022 },
      },
    ],
  });
  let beforeProg;
  let after;
  let afterProg;
  try {
    beforeProg = before.operation.createdPrograms[0];
    const beforeErrs = beforeProg.getSemanticDiagnostics().length;

    after = before.update({
      fileSystem: createFileSystemLayer([[virtualFile, "export const mutez: bigint = 100n;"]]),
      ensurePrograms: [beforeProg.id],
    });
    afterProg = after.getProgram(beforeProg.id);
    const afterErrs = afterProg.getSemanticDiagnostics().length;
    console.log(`Snapshot layer check: before=${beforeErrs} error(s), after=${afterErrs} error(s)`);
  } finally {
    afterProg?.[Symbol.dispose]?.();
    after?.[Symbol.dispose]?.();
    beforeProg?.[Symbol.dispose]?.();
    before?.[Symbol.dispose]?.();
  }
} finally {
  program?.[Symbol.dispose]?.();
  api?.[Symbol.dispose]?.();
}
