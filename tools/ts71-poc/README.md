# TypeScript 7.1 RC proof of concept

This directory contains three standalone probes built on `typescript@7.1.1-rc`.

## Gherkin content mapper

`gherkin-content-mapper/` implements the TypeScript 7.1 JSON-RPC content mapper protocol for `.feature` files. It loads step definitions from `apps/desktop-e2e/src/steps/*.ts`, emits typed module exports for each feature file, and reports diagnostics at exact `.feature` file coordinates when a step has no matching definition.

Run:

```bash
cd tools/ts71-poc
npm install
npm run check:content-mappers
npm run check:content-mappers:broken
```

`check:content-mappers` passes on all four files in `apps/desktop-e2e/src/features/`. `check:content-mappers:broken` exits with code 2 and reports `umami-gherkin1001` at `fixtures/broken.feature(5,10)`.

## Go-speed UI handler auditor (`typescript/sync`, `typescript/ast`, `typescript/fs`)

`src/audit-ui-handlers.mjs` uses the TypeScript 7.1 sync API to parse all 486 non-test TSX files in `apps/web/src` and `apps/desktop/src`, count `onClick`, `onChange`, `onKeyDown`, `onKeyUp`, and `onSubmit` JSX attributes, and verify an in-memory edit with `createSnapshot` and `createFileSystemLayer`.

Run:

```bash
npm run audit:ui-handlers
```

Measured on this machine: 486 TSX files parsed in 369.0ms, 322 interactive JSX handlers across 211 files (209 `onClick`, 87 `onSubmit`, 25 `onChange`, 1 `onKeyDown`), snapshot check `before=1 error(s), after=0 error(s)`.

## ES2026 library and ambient import attributes

`src/es2026-and-import-attrs.ts` and `src/import-attrs.d.ts` verify `--target es2026`, `--lib es2026` (`Uint8Array.fromHex`, `Uint8Array.prototype.toHex`, `JSON.rawJSON`, `Map.prototype.getOrInsertComputed`), and `declare module "*" with { type: "text" | "bytes" | "css" }`.

Run:

```bash
npm run check:es2026
```
