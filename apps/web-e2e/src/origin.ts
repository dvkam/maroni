// Where serve-dist.ts serves the built app. The port is the suite's own, so a `vite preview` of
// the web app (port 4173) can run at the same time and is never mistaken for this server.
export const APP_PORT = 4319;
export const APP_ORIGIN = `http://127.0.0.1:${APP_PORT}`;
