// JavaScript on purpose: Vite only replaces `import.meta.env` when it appears literally, and a
// TypeScript cast or Vite's global types would be needed to write it in a .ts file that core,
// state and the other packages type-check from source. Outside Vite (the CommonJS build) it is
// undefined.
/** @returns {Readonly<Record<string, unknown>> | undefined} */
// oxlint-disable-next-line typescript/no-unsafe-return -- import.meta.env has no type without Vite's types; resolveSocialAuthConfig checks every value it reads
export const viteEnv = () => import.meta.env;
