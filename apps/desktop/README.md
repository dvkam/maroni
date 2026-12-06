# Umami Desktop

`pnpm dev:desktop` at the workspace root starts the renderer at `http://127.0.0.1:3000`. For the Electron shell, run `pnpm build` and `pnpm --filter @umami/desktop electron:start` in another terminal while the renderer is running.

## End-to-end tests

Install Docker with Compose. Install Chromium with `pnpm --filter @umami/desktop-e2e exec playwright install chromium --with-deps`.

Run `pnpm test:e2e` at the workspace root. The runner starts a production preview on port 3000. To focus on a scenario after building, add the `@focus` tag locally and run `pnpm --filter @umami/desktop-e2e test:e2e:focus`.

## Packaging

Build first, then run the desktop workspace's `electron:package:mac`, `electron:package:win`, or `electron:package:linux` script. The macOS release needs signing and notarization credentials. To debug a local macOS package with DevTools, use `electron:package:mac:debug`.

For Windows signing with the USB certificate, run this in the desktop workspace after packaging:

```powershell
signtool sign /tr http://timestamp.sectigo.com /td sha256 /fd sha256 /a '.\dist\<installer>.exe'
```
