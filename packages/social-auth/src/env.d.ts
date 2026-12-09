// Apps bundle this package with Vite, which replaces import.meta.env at build time. Outside Vite
// (the CommonJS build, plain Node) it may be missing.
interface ImportMeta {
  readonly env?: Readonly<Record<string, unknown>>;
}
